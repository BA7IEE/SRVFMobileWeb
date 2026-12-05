export function safeTarget(value: unknown): string {
  if (value == null) return '/my/activities';
  if (
    typeof value !== 'string' ||
    value.length > 300 ||
    /[\\%?#\s]/.test(value) ||
    value.startsWith('//')
  )
    return '/activities';
  const id = '[a-zA-Z0-9_-]{1,64}';
  const patterns = [
    /^\/managed\/work$/,
    /^\/activities$/,
    new RegExp(`^/activities/${id}(?:/register(?:/invitation)?|/sessions/${id}/attendance)?$`),
    /^\/my(?:\/(?:activities|insurance|participation|notices|certificates|contents|team-join)(?:\/[a-zA-Z0-9_-]{1,64})?)?$/,
    new RegExp(`^/managed/activities(?:/${id}/(?:registrations|onsite(?:/people)?))?$`),
  ];
  return patterns.some((p) => p.test(value)) ? value : '/activities';
}

export function hasInAppHistory(back: unknown) {
  return (
    typeof back === 'string' &&
    back.startsWith('/') &&
    !back.startsWith('//') &&
    !back.startsWith('/login')
  );
}

export function parentTarget(path: string): string {
  const safe = safeTarget(path);
  if (/^\/activities\/[^/]+\/register(?:\/invitation)?$/.test(safe))
    return safe.replace(/\/register(?:\/invitation)?$/, '');
  if (safe.endsWith('/attendance')) return '/my/activities';
  if (/^\/activities\/[^/]+$/.test(safe)) return '/activities';
  if (safe.endsWith('/onsite/people')) return safe.replace(/\/people$/, '');
  if (/^\/managed\/activities\/[^/]+\//.test(safe)) return '/managed/activities';
  if (safe === '/managed/activities' || safe.startsWith('/my/')) return '/my';
  return '/activities';
}
