import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  AnnouncementData,
  BroadcastHistoryItem,
  Campaign,
  NotificationLog,
  SentMessage,
  Student,
  TrackType,
  GradeType,
} from './types';
import { DEFAULT_ANNOUNCEMENT_KA, DEFAULT_ANNOUNCEMENT_EN } from './mockData';
import { Language, translations } from './translations';
import { getStudentDisplayName, georgianToLatin, formatSentAt, renderTemplate } from './utils';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Header } from './components/Header';
import { KpiBar } from './components/KpiBar';
import { StudentList } from './components/StudentList';
import { StudentModal } from './components/StudentModal';
import { AnnouncementForm } from './components/AnnouncementForm';
import { HistoryExport } from './components/HistoryExport';
import { Login } from './components/Login';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const STORAGE_KEY_THEME = 'ala_theme_v1';
const STORAGE_KEY_LANG = 'ala_lang_v1';

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: 'admin' | 'organizer';
}

interface DatabaseStudent {
  id: string;
  full_name: string;
  grade_or_track: string;
  email: string;
  phone: string | null;
  telegram_chat_id: string | null;
}

const withTimeout = async <T,>(promise: PromiseLike<T>, ms = 12000): Promise<T> =>
  Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Supabase request timed out.')), ms),
    ),
  ]);

const clearLegacyDemoKeys = () => {
  try {
    Object.keys(localStorage).forEach((key) => {
      if (
        key.startsWith('ala_') ||
        key.startsWith('demo_') ||
        key === 'organizerMode' ||
        key === 'guestSession'
      ) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // Storage can be unavailable; authentication state is still cleared in React.
  }
};

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const savedTheme = localStorage.getItem(STORAGE_KEY_THEME);
      if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch {
      // Theme preference is optional.
    }
    return 'light';
  });

  const [lang, setLang] = useState<Language>(() => {
    try {
      const savedLang = localStorage.getItem(STORAGE_KEY_LANG);
      if (savedLang === 'ka' || savedLang === 'en') return savedLang;
    } catch {
      // Language preference is optional.
    }
    return 'ka';
  });

  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [announcements, setAnnouncements] = useState<{ ka: AnnouncementData; en: AnnouncementData }>({
    ka: DEFAULT_ANNOUNCEMENT_KA,
    en: DEFAULT_ANNOUNCEMENT_EN,
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [channel, setChannel] = useState<'email' | 'telegram' | 'sms'>('telegram');
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [toastNotification, setToastNotification] = useState<{
    type: 'success' | 'warning';
    message: string;
  } | null>(null);

  const t = translations[lang];
  const currentAnnouncement = announcements[lang];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch {
      // Theme persistence is optional.
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LANG, lang);
      document.documentElement.lang = lang;
    } catch {
      // Language persistence is optional.
    }
    document.title = t.pageTitle;
  }, [lang, t.pageTitle]);

  useEffect(() => {
    if (!toastNotification) return;
    const timer = window.setTimeout(() => setToastNotification(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastNotification]);

  const clearAuthenticatedState = useCallback(() => {
    setSession(null);
    setUser(null);
    setProfile(null);
    setStudents([]);
    setCampaigns([]);
    setNotificationLogs([]);
    setSelectedIds([]);
    setIsModalOpen(false);
    setWarningMessage(null);
    setToastNotification(null);
    setDataError(null);
    setAuthError(null);
  }, []);

  const loadData = useCallback(async (userId: string) => {
    setDataLoading(true);
    setDataError(null);

    try {
      const [profileResult, studentsResult, campaignsResult, logsResult] = await Promise.all([
        withTimeout(supabase.from('profiles').select('id,email,full_name,role').eq('id', userId).maybeSingle()),
        withTimeout(supabase.from('students').select('*').order('created_at', { ascending: true })),
        withTimeout(supabase.from('campaigns').select('*').order('created_at', { ascending: false })),
        withTimeout(supabase.from('notification_logs').select('*').order('sent_at', { ascending: false })),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (!profileResult.data) {
        throw new Error('No profile found for this authenticated user.');
      }

      const fetchedProfile = profileResult.data as Profile;
      if (fetchedProfile.role !== 'admin' && fetchedProfile.role !== 'organizer') {
        throw new Error('This account has no valid application role.');
      }
      setProfile(fetchedProfile);

      const tableErrors: string[] = [];
      if (studentsResult.error) tableErrors.push(studentsResult.error.message);
      if (campaignsResult.error) tableErrors.push(campaignsResult.error.message);
      if (logsResult.error) tableErrors.push(logsResult.error.message);

      const fetchedStudents = (studentsResult.data ?? []) as DatabaseStudent[];
      const mappedStudents: Student[] = fetchedStudents.map((row) => {
        const nameParts = (row.full_name || '').trim().split(/\s+/);
        const firstName = nameParts.shift() || '';
        const lastName = nameParts.join(' ');
        const gradeMatch = row.grade_or_track.match(/(\d+)/);
        const grade = (gradeMatch ? Number(gradeMatch[1]) : 10) as GradeType;
        const track: TrackType =
          row.grade_or_track.includes('Exchange') ||
          row.grade_or_track.includes('გაცვლითი')
            ? 'გაცვლითი პროგრამები'
            : 'კინგსის ტიპის ოლიმპიადა';

        return {
          id: row.id,
          firstName,
          lastName,
          firstNameEn: georgianToLatin(firstName),
          lastNameEn: georgianToLatin(lastName),
          grade: grade >= 8 && grade <= 12 ? grade : 10,
          track,
          contact: row.email || row.phone || row.telegram_chat_id || '',
          email: row.email,
          phone: row.phone ?? undefined,
          telegram_chat_id: row.telegram_chat_id ?? undefined,
        };
      });

      setStudents(mappedStudents);
      setSelectedIds([]);
      setCampaigns((campaignsResult.data ?? []) as Campaign[]);
      setNotificationLogs((logsResult.data ?? []) as NotificationLog[]);

      if (tableErrors.length > 0) {
        setDataError(`Some data could not be loaded: ${tableErrors.join('; ')}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load Supabase data.';
      setProfile(null);
      setStudents([]);
      setCampaigns([]);
      setNotificationLogs([]);
      setDataError(message);
      setAuthError(message);
    } finally {
      setDataLoading(false);
    }
  }, []);

  const applySession = useCallback(async (nextSession: Session | null) => {
    if (!nextSession?.user) {
      clearAuthenticatedState();
      setAuthLoading(false);
      return;
    }

    setSession(nextSession);
    setUser(nextSession.user);
    setAuthError(null);
    await loadData(nextSession.user.id);
    setAuthLoading(false);
  }, [clearAuthenticatedState, loadData]);

  useEffect(() => {
    let mounted = true;

    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      setAuthError('Supabase environment variables are not configured.');
    }

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) void applySession(data.session);
    }).catch(() => {
      if (mounted) {
        clearAuthenticatedState();
        setAuthError('Unable to verify your authenticated session.');
        setAuthLoading(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) void applySession(nextSession);
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [applySession, clearAuthenticatedState]);

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Sign out failed:', error);
    } finally {
      clearLegacyDemoKeys();
      clearAuthenticatedState();
    }
  };

  const handleScrollTo = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const handleToggleLang = () => setLang((prev) => (prev === 'ka' ? 'en' : 'ka'));

  const handleAnnouncementChange = (updated: AnnouncementData) => {
    setAnnouncements((prev) => ({ ...prev, [lang]: updated }));
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
    setWarningMessage(null);
  };

  const handleSelectAll = (ids: string[]) => setSelectedIds(ids);
  const handleDeselectAll = () => setSelectedIds([]);

  const handleAddStudent = async (newStudentData: Omit<Student, 'id'>) => {
    if (profile?.role !== 'admin') {
      setToastNotification({ type: 'warning', message: lang === 'ka' ? 'მხოლოდ ადმინს შეუძლია სტუდენტის დამატება.' : 'Only Admins can add students.' });
      return;
    }

    const fullName = `${newStudentData.firstName} ${newStudentData.lastName}`.trim();
    const isEmail = newStudentData.contact.includes('@');
    try {
      const { data, error } = await supabase
        .from('students')
        .insert({
          full_name: fullName,
          grade_or_track: `${newStudentData.track} - Grade ${newStudentData.grade}`,
          email: isEmail ? newStudentData.contact : '',
          phone: isEmail ? null : newStudentData.contact,
          telegram_chat_id: newStudentData.telegram_chat_id?.trim() || null,
        })
        .select('*')
        .single();

      if (error) throw error;

      const newStudent: Student = {
        ...newStudentData,
        id: data.id,
        firstNameEn: newStudentData.firstNameEn || georgianToLatin(newStudentData.firstName),
        lastNameEn: newStudentData.lastNameEn || georgianToLatin(newStudentData.lastName),
        contact: newStudentData.contact,
      };
      setStudents((prev) => [newStudent, ...prev]);
      setSelectedIds((prev) => [newStudent.id, ...prev]);
      const names = getStudentDisplayName(newStudent, lang);
      setToastNotification({ type: 'success', message: t.studentAdded(names.fullName) });
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'Unable to add student.');
      setToastNotification({ type: 'warning', message: lang === 'ka' ? 'სტუდენტის დამატება ვერ მოხერხდა.' : 'Unable to add student.' });
    }
  };

  const handleDeleteStudent = async (id: string) => {
    if (profile?.role !== 'admin') {
      setToastNotification({ type: 'warning', message: lang === 'ka' ? 'მხოლოდ ადმინს შეუძლია სტუდენტის წაშლა.' : 'Only Admins can delete students.' });
      return;
    }

    try {
      const { error } = await supabase.from('students').delete().eq('id', id);
      if (error) throw error;
      setStudents((prev) => prev.filter((student) => student.id !== id));
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      setToastNotification({ type: 'success', message: t.studentDeleted });
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'Unable to delete student.');
      setToastNotification({ type: 'warning', message: lang === 'ka' ? 'სტუდენტის წაშლა ვერ მოხერხდა.' : 'Unable to delete student.' });
    }
  };

  const handleResetData = () => {
    if (window.confirm(t.resetConfirm)) {
      if (user) void loadData(user.id);
    }
  };

  const selectedStudents = students.filter((student) => selectedIds.includes(student.id));

  const history = useMemo<BroadcastHistoryItem[]>(() => {
    return campaigns.map((campaign) => {
      const campaignLogs = notificationLogs.filter((log) => log.campaign_id === campaign.id);
      const messages: SentMessage[] = campaignLogs.map((log) => {
        const student = students.find((item) => item.id === log.student_id);
        return {
          studentId: log.student_id,
          studentName: log.student_name,
          studentNameEn: student ? getStudentDisplayName(student, 'en').fullName : log.student_name,
          grade: student?.grade ?? 10,
          track: student?.track ?? 'კინგსის ტიპის ოლიმპიადა',
          contact: log.recipient_contact,
          renderedText: log.rendered_message,
          status: log.status,
          errorMessage: log.error_message,
          channel: log.channel,
        };
      });

      return {
        id: campaign.id,
        eventName: campaign.title,
        sentAt: campaign.created_at ? formatSentAt(new Date(campaign.created_at)) : '',
        recipientCount: campaign.recipient_ids?.length ?? messages.length,
        status: campaign.status,
        messages,
        announcementData: {
          eventName: campaign.title,
          date: '',
          time: '',
          location: '',
          template: campaign.message_template,
          channel: campaign.channel,
        },
        campaignStatus: campaign.status,
        channel: campaign.channel,
      };
    });
  }, [campaigns, notificationLogs, students]);

  const handleSend = async () => {
    if (profile?.role !== 'admin') {
      setToastNotification({
        type: 'warning',
        message: lang === 'ka'
          ? 'მასობრივი ანონსის დამტკიცება მხოლოდ ადმინისთვის'
          : 'Only Admins can approve and send announcements',
      });
      return;
    }
    if (selectedStudents.length === 0) {
      setWarningMessage(t.sendWarningZero);
      setToastNotification({ type: 'warning', message: t.sendWarningZero });
      return;
    }
    if (!currentAnnouncement.eventName.trim()) {
      setWarningMessage(t.sendWarningName);
      setToastNotification({ type: 'warning', message: t.sendWarningName });
      return;
    }
    if (!currentAnnouncement.template.trim()) {
      setWarningMessage(t.sendWarningTemplate);
      setToastNotification({ type: 'warning', message: t.sendWarningTemplate });
      return;
    }

    const renderedMessages: SentMessage[] = selectedStudents.map((student) => ({
      studentId: student.id,
      studentName: getStudentDisplayName(student, 'ka').fullName,
      studentNameEn: getStudentDisplayName(student, 'en').fullName,
      grade: student.grade,
      track: student.track,
      contact: student.telegram_chat_id || student.contact,
      renderedText: renderTemplate(currentAnnouncement.template, student, currentAnnouncement, lang),
      channel,
    }));

    try {
      const { data: campaign, error: campaignError } = await supabase
        .from('campaigns')
        .insert({
          title: currentAnnouncement.eventName,
          message_template: currentAnnouncement.template,
          channel,
          recipient_ids: selectedStudents.map((student) => student.id),
          status: 'completed',
          created_by: user?.id,
        })
        .select('*')
        .single();

      if (campaignError) throw campaignError;

      let deliveredStatuses: Array<{ id: string; status: 'sent' | 'failed'; error?: string }> =
        renderedMessages.map((message) => ({ id: message.studentId, status: 'sent' }));

      if (channel === 'telegram') {
        const response = await fetch('/api/send-telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipients: renderedMessages.map((message) => ({
              id: message.studentId,
              fullName: message.studentName,
              telegramChatId: selectedStudents.find((student) => student.id === message.studentId)?.telegram_chat_id,
              message: message.renderedText,
            })),
          }),
        });

        if (!response.ok) {
          const errorBody = await response.json() as { error?: string };
          throw new Error(errorBody.error || 'Telegram delivery request failed');
        }

        const body = await response.json() as {
          results: Array<{ id: string; status: 'sent' | 'failed'; error?: string }>;
        };
        deliveredStatuses = body.results;
      }

      const statusById = new Map(deliveredStatuses.map((result) => [result.id, result]));
      const logs = renderedMessages.map((message) => {
        const delivery = statusById.get(message.studentId);
        return {
          campaign_id: campaign.id,
          student_id: message.studentId,
          student_name: message.studentName,
          channel,
          recipient_contact: channel === 'telegram'
            ? selectedStudents.find((student) => student.id === message.studentId)?.telegram_chat_id || 'Missing Telegram Chat ID'
            : message.contact,
          rendered_message: message.renderedText,
          status: delivery?.status ?? 'failed',
          error_message: delivery?.error ?? null,
          idempotency_key: `${campaign.id}_${message.studentId}_${channel}`,
          sent_at: new Date().toISOString(),
        };
      });

      const { error: logsError } = await supabase
        .from('notification_logs')
        .upsert(logs, { onConflict: 'idempotency_key' });
      if (logsError) throw logsError;

      await loadData(user?.id ?? '');

      const sentCount = deliveredStatuses.filter((result) => result.status === 'sent').length;
      const failedCount = deliveredStatuses.length - sentCount;
      setToastNotification({
        type: failedCount > 0 ? 'warning' : 'success',
        message: channel === 'telegram'
          ? `Sent to ${sentCount} via Telegram, ${failedCount} skipped/failed`
          : `SMS / Demo: ${sentCount} simulated, ${failedCount} failed`,
      });
      setWarningMessage(null);
      window.setTimeout(() => handleScrollTo('history-section'), 150);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to send announcement.';
      setDataError(message);
      setToastNotification({ type: 'warning', message });
    }
  };

  const handleClearHistory = async () => {
    if (window.confirm(t.clearHistoryConfirm)) {
      const { error: logsError } = await supabase
        .from('notification_logs')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (logsError) {
        setToastNotification({ type: 'warning', message: logsError.message });
        return;
      }

      const { error: campaignsError } = await supabase
        .from('campaigns')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (campaignsError) {
        setToastNotification({ type: 'warning', message: campaignsError.message });
        return;
      }

      setCampaigns([]);
      setNotificationLogs([]);
      setToastNotification({ type: 'success', message: t.historyCleared });
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
    const { error: logsError } = await supabase
      .from('notification_logs')
      .delete()
      .eq('campaign_id', id);
    if (logsError) {
      setToastNotification({ type: 'warning', message: logsError.message });
      return;
    }

    const { error: campaignError } = await supabase
      .from('campaigns')
      .delete()
      .eq('id', id);
    if (campaignError) {
      setToastNotification({ type: 'warning', message: campaignError.message });
      return;
    }

    setCampaigns((prev) => prev.filter((item) => item.id !== id));
    setNotificationLogs((prev) => prev.filter((item) => item.campaign_id !== id));
    setToastNotification({ type: 'success', message: t.historyItemDeleted });
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-slate-600 dark:text-slate-300">
          <div className="w-10 h-10 rounded-full border-4 border-slate-300 border-t-blue-600 animate-spin" />
          <p className="text-sm font-semibold">{lang === 'ka' ? 'სესიის შემოწმება...' : 'Checking session...'}</p>
        </div>
      </div>
    );
  }

  if (!session || !user || !profile) {
    return <Login lang={lang} authMessage={authError} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      {toastNotification && (
        <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border ${
          toastNotification.type === 'warning'
            ? 'bg-amber-950/90 text-amber-100 border-amber-600/80'
            : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-slate-100'
        }`}>
          {toastNotification.type === 'warning'
            ? <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0" />
            : <CheckCircle2 className="w-5 h-5 text-emerald-400 dark:text-emerald-600 flex-shrink-0" />}
          <span className="text-xs sm:text-sm font-semibold">{toastNotification.message}</span>
          <button onClick={() => setToastNotification(null)} className="ml-2 text-xs font-bold opacity-70">✕</button>
        </div>
      )}

      <Header
        totalStudents={students.length}
        selectedCount={selectedIds.length}
        historyCount={history.length}
        onResetData={handleResetData}
        onScrollTo={handleScrollTo}
        lang={lang}
        onToggleLang={handleToggleLang}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        userRole={profile.role}
        userEmail={profile.email || user.email}
        onLogout={handleSignOut}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8">
        {dataError && (
          <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{dataError}</span>
          </div>
        )}

        {dataLoading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 flex items-center justify-center gap-3">
            <div className="w-6 h-6 rounded-full border-3 border-slate-300 border-t-blue-600 animate-spin" />
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              {lang === 'ka' ? 'მონაცემების ჩატვირთვა...' : 'Loading data...'}
            </span>
          </div>
        ) : (
          <>
            <KpiBar
              totalStudents={students.length}
              selectedRecipients={selectedIds.length}
              sentCampaigns={campaigns.length}
              lang={lang}
              onScrollTo={handleScrollTo}
            />

            {students.length === 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-500">
                {lang === 'ka' ? 'სტუდენტების სია ცარიელია.' : 'There are no students.'}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section id="students-section" className="lg:col-span-5 scroll-mt-24">
                <StudentList
                  students={students}
                  selectedIds={selectedIds}
                  onToggleSelect={handleToggleSelect}
                  onSelectAll={handleSelectAll}
                  onDeselectAll={handleDeselectAll}
                  onDeleteStudent={handleDeleteStudent}
                  onOpenAddModal={() => {
                    if (profile.role === 'admin') setIsModalOpen(true);
                  }}
                  onResetData={handleResetData}
                  lang={lang}
                  userRole={profile.role}
                />
              </section>

              <section id="announcement-section" className="lg:col-span-7 scroll-mt-24">
                <AnnouncementForm
                  announcement={currentAnnouncement}
                  onChange={handleAnnouncementChange}
                  selectedStudents={selectedStudents}
                  onSend={handleSend}
                  warningMessage={warningMessage}
                  setWarningMessage={setWarningMessage}
                  lang={lang}
                  userRole={profile.role}
                  channel={channel}
                  onChannelChange={setChannel}
                />
              </section>
            </div>

            <section id="history-section" className="scroll-mt-24 pt-2">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                <h2 className="text-lg font-bold">{t.historyHeading}</h2>
              </div>
              <HistoryExport
                history={history}
                onClearHistory={handleClearHistory}
                onDeleteHistoryItem={handleDeleteHistoryItem}
                lang={lang}
              />
            </section>
          </>
        )}
      </main>

      <StudentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAddStudent={handleAddStudent}
        lang={lang}
      />

      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-5 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
        <p>{t.footerCopyright}</p>
      </footer>
    </div>
  );
};

export default App;
