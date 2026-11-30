import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import crypto from 'crypto';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or invalid authorization token' });
    }
    const token = authHeader.split(' ')[1];

    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      return res.status(500).json({ error: 'Server configuration error' });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false } });

    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (!profile || profile.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Admin role required' });
    }

    const { campaign_id, student_id, forceResend } = req.body;
    if (!campaign_id || !student_id) {
      return res.status(400).json({ error: 'Missing campaign_id or student_id' });
    }

    const { data: campaign } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single();
    const { data: student } = await supabaseAdmin.from('students').select('*').eq('id', student_id).single();

    if (!campaign || !student) {
      return res.status(404).json({ error: 'Campaign or student not found' });
    }

    let renderedMessage = campaign.message_template
      .replace(/{{full_name}}/g, student.full_name || '')
      .replace(/{{grade_or_track}}/g, student.grade_or_track || '')
      .replace(/{{email}}/g, student.email || '')
      .replace(/{{phone}}/g, student.phone || '');

    const messageHash = crypto.createHash('sha256').update(renderedMessage).digest('hex').substring(0, 16);
    const todayStr = new Date().toISOString().split('T')[0];
    const idempotencyKey = `${student_id}_${messageHash}_${todayStr}`;

    const { data: existingLog } = await supabaseAdmin
      .from('notification_logs')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingLog && existingLog.status === 'sent' && !forceResend) {
      return res.status(200).json({ success: true, skipped: true, log: existingLog });
    }

    const channel = campaign.channel;
    let status: 'sent' | 'failed' = 'failed';
    let errorMessage: string | null = null;
    let recipientContact = '';

    if (channel === 'email') {
      recipientContact = student.email;
      const resendKey = process.env.RESEND_API_KEY;
      if (!resendKey) {
        errorMessage = 'Resend API key not configured';
      } else {
        const resend = new Resend(resendKey);
        const r = await resend.emails.send({
          from: 'Young Leaders Academy <onboarding@resend.dev>',
          to: [student.email],
          subject: campaign.title,
          text: renderedMessage
        });
        if (r.error) errorMessage = r.error.message;
        else status = 'sent';
      }
    } else if (channel === 'telegram') {
      recipientContact = student.telegram_chat_id || 'No Telegram ID';
      const tgToken = process.env.TELEGRAM_BOT_TOKEN;
      if (!tgToken || !student.telegram_chat_id) {
        errorMessage = !tgToken ? 'Telegram bot token not configured' : 'Student telegram chat ID missing';
      } else {
        const resp = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: student.telegram_chat_id, text: renderedMessage })
        });
        const d = await resp.json() as any;
        if (d.ok) status = 'sent';
        else errorMessage = d.description || 'Telegram API error';
      }
    } else if (channel === 'sms') {
      recipientContact = student.phone || 'No Phone';
      errorMessage = 'SMS gateway not configured';
      status = 'failed';
    } else {
      errorMessage = `Unsupported channel: ${channel}`;
    }

    const logPayload = {
      campaign_id,
      student_id,
      student_name: student.full_name,
      channel,
      recipient_contact: recipientContact,
      rendered_message: renderedMessage,
      status,
      error_message: errorMessage,
      idempotency_key: idempotencyKey,
      sent_at: new Date().toISOString()
    };

    const { data: savedLog } = await supabaseAdmin
      .from('notification_logs')
      .upsert(logPayload, { onConflict: 'idempotency_key' })
      .select()
      .single();

    if (status === 'failed') {
      return res.status(400).json({ success: false, error: errorMessage, log: savedLog || logPayload });
    }

    return res.status(200).json({ success: true, log: savedLog || logPayload });

  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
