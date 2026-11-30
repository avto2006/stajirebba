export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'Telegram bot token is not configured' });
  }

  const recipients = Array.isArray(req.body?.recipients) ? req.body.recipients : null;
  if (!recipients) {
    return res.status(400).json({ error: 'recipients must be an array' });
  }

  const results = await Promise.all(recipients.map(async (recipient: {
    id: string;
    fullName: string;
    telegramChatId?: string;
    message: string;
  }) => {
    const chatId = typeof recipient.telegramChatId === 'string'
      ? recipient.telegramChatId.trim()
      : '';

    if (!chatId) {
      return {
        id: recipient.id,
        status: 'failed' as const,
        error: 'Telegram Chat ID missing',
      };
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: recipient.message,
        }),
      });
      const data = await response.json() as { ok?: boolean; description?: string };

      if (!data.ok) {
        return {
          id: recipient.id,
          status: 'failed' as const,
          error: data.description || 'Telegram API returned an error',
        };
      }

      return { id: recipient.id, status: 'sent' as const };
    } catch (error) {
      return {
        id: recipient.id,
        status: 'failed' as const,
        error: error instanceof Error ? error.message : 'Telegram request failed',
      };
    }
  }));

  return res.status(200).json({ results });
}
