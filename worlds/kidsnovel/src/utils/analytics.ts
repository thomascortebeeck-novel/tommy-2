declare global {
  interface Window { dataLayer: Record<string, any>[]; }
}

export function pushEvent(event: string, params?: Record<string, any>) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...params });
}
