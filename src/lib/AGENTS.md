# Invitation access
- App emails use the server-only managed email template helper; never add queues, email cron processors, or browser send endpoints. Why: Lovable owns delivery, retries, suppression, and unsubscribe handling.
- Team invites use external Auth token hashes in URL fragments, scoped to owner and linked user; never store passwords or invite tokens in chats. Why: safe staff access.
- Default WhatsApp templates (notification, reminder, team invite) are ensured together on connection and on every template listing; a rejected invite with outdated text is edited in place, never deleted. Why: Meta blocks reusing a deleted name, and invite text must avoid password/security wording (classified as Authentication).
- Meeting reminders go out by WhatsApp and email in the same cron pass, one idempotent email per meeting row; either channel delivering marks the meeting reminded. Why: a pending WhatsApp template must not block the reminder, and retries must not duplicate emails.
