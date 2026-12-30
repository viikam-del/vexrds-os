export const TOUR_EVENT = "company-os:tour-change";

export function triggerPlatformTour() {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem("company_os_tour_open", "1");
  window.dispatchEvent(new Event(TOUR_EVENT));
}
