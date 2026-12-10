type PasswordFieldProps = {
  label: string
  name: string
  newPassword?: boolean
}

export function PasswordField({ label, name, newPassword }: PasswordFieldProps) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <input
        className="h-9 w-full rounded-md border bg-background px-3"
        name={name}
        type="password"
        autoComplete={newPassword ? 'new-password' : 'current-password'}
        minLength={newPassword ? 12 : undefined}
        maxLength={1024}
        required
      />
    </label>
  )
}
