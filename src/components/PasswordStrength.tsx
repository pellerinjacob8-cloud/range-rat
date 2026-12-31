function passwordStrength(pw: string): { label: string; color: string; bars: number } {
  if (pw.length === 0) return { label: "", color: "", bars: 0 };
  if (pw.length < 8) return { label: "Too short", color: "bg-primary/40", bars: 1 };
  const hasUpper = /[A-Z]/.test(pw);
  const hasNum = /[0-9]/.test(pw);
  const hasSpecial = /[^A-Za-z0-9]/.test(pw);
  const score = [hasUpper, hasNum, hasSpecial].filter(Boolean).length;
  if (score === 0) return { label: "Weak", color: "bg-primary/50", bars: 1 };
  if (score === 1) return { label: "Fair", color: "bg-primary/65", bars: 2 };
  if (score === 2) return { label: "Good", color: "bg-primary/80", bars: 3 };
  return { label: "Strong", color: "bg-primary", bars: 4 };
}

// Four bars and a word, under the password on signup and New password. A
// guide only: the one rule is 8 characters.
export function PasswordStrength({ password }: { password: string }) {
  const strength = passwordStrength(password);
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1 flex-1">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className={`h-1 flex-1 rounded-full ${i <= strength.bars ? strength.color : "bg-border"}`} />
        ))}
      </div>
      {strength.label && <p className="text-[11px] font-semibold text-muted-foreground w-12 text-right">{strength.label}</p>}
    </div>
  );
}
