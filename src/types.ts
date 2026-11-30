export type TrackType = 'გაცვლითი პროგრამები' | 'კინგსის ტიპის ოლიმპიადა';

export type GradeType = 8 | 9 | 10 | 11 | 12;

export interface Student {
  id: string;
  firstName: string;
  lastName: string;
  firstNameEn?: string;
  lastNameEn?: string;
  grade: GradeType;
  track: TrackType;
  contact: string;
  full_name?: string;
  email?: string;
  phone?: string;
  telegram_chat_id?: string;
}

export interface AnnouncementData {
  eventName: string;
  date: string;
  time: string;
  location: string;
  template: string;
  channel: 'email' | 'telegram' | 'sms';
}

export interface Campaign {
  id: string;
  title: string;
  message_template: string;
  channel: 'email' | 'telegram' | 'sms';
  recipient_ids: string[];
  status: 'pending_approval' | 'approved' | 'completed';
  created_by?: string;
  approved_by?: string;
  created_at?: string;
}

export interface NotificationLog {
  id: string;
  campaign_id: string;
  student_id: string;
  student_name: string;
  channel: 'email' | 'telegram' | 'sms';
  recipient_contact: string;
  rendered_message: string;
  status: 'sent' | 'failed';
  error_message?: string;
  idempotency_key: string;
  sent_at: string;
}

export interface SentMessage {
  studentId: string;
  studentName: string;
  studentNameEn?: string;
  grade: GradeType;
  track: TrackType;
  contact: string;
  renderedText: string;
  status?: 'sent' | 'failed';
  errorMessage?: string;
  channel?: 'email' | 'telegram' | 'sms';
}

export interface BroadcastHistoryItem {
  id: string;
  eventName: string;
  sentAt: string;
  recipientCount: number;
  status: string;
  messages: SentMessage[];
  announcementData: AnnouncementData;
  campaignStatus?: 'pending_approval' | 'approved' | 'completed';
  channel?: 'email' | 'telegram' | 'sms';
}
