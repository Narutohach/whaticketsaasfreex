export const isDesktopApp = () => Boolean(window.hactoDesktop?.isDesktop);

export const getDesktopSip = () => {
  if (!isDesktopApp() || !window.hactoDesktop?.sip) return null;
  return window.hactoDesktop.sip;
};
