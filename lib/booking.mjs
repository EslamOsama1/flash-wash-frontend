export const bookingSlug = pathname => /^\/b\/([^/]+)\/?$/.exec(pathname)?.[1] || '';

export function customerKey(key, pathname = typeof window === 'undefined' ? '/' : window.location.pathname) {
  const slug = bookingSlug(pathname);
  // Leave existing main-branch devices and pending retries untouched.
  return slug ? 'booking:' + slug + ':' + key : key;
}

export function bookingUrl(origin, branch) {
  return origin + (branch.isMain ? '/' : '/b/' + branch.slug);
}
