export interface PasswordStrength {
  score: number;
  label: string;
  color: string;
}

export function evaluatePasswordStrength(
  pw: string,
  mediumMinLength = 12,
): PasswordStrength {
  if (!pw) return { score: 0, label: "", color: "var(--muted-foreground)" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= mediumMinLength) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1)
    return { score: 1, label: "较弱", color: "var(--destructive)" };
  if (score === 2)
    return { score: 2, label: "一般", color: "var(--warning)" };
  if (score === 3) return { score: 3, label: "强", color: "var(--brand)" };
  return { score: 4, label: "极强", color: "var(--success)" };
}
