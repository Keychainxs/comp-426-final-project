export function householdInvitePath(code: string) {
  return `/?${new URLSearchParams({ invite: code })}#households-title`;
}

export function inviteCodeFromInput(input: string) {
  const value = input.trim();
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.searchParams.get("invite")?.trim() ?? "";
  } catch {
    return value;
  }
}
