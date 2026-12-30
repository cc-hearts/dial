export interface PasswordStrength {
  score: number;
  label: string;
}

export function evaluatePasswordStrength(
  pw: string,
  mediumMinLength = 12,
): PasswordStrength {
  if (!pw) return { score: 0, label: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= mediumMinLength) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "较弱" };
  if (score === 2) return { score: 2, label: "一般" };
  if (score === 3) return { score: 3, label: "强" };
  return { score: 4, label: "极强" };
}
