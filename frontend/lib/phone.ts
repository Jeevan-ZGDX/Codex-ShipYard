export function normalizePhone(value?: string) {
  const digits = (value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

export function whatsappReminderUrl(phone: string, customerName: string, balanceMinor: number, tamil = true) {
  const message = tamil
    ? `வணக்கம் ${customerName}, உங்கள் கணக்கில் நிலுவை ₹${(balanceMinor / 100).toFixed(2)} உள்ளது. தயவு செய்து செலுத்தவும். நன்றி.`
    : `Hello ${customerName}, your outstanding balance is ₹${(balanceMinor / 100).toFixed(2)}. Please make the payment. Thank you.`;
  return `https://wa.me/${normalizePhone(phone).replace("+", "")}?text=${encodeURIComponent(message)}`;
}
