export const NOTIFICATION_VISUALS = Object.freeze({
  created: { icon: 'ti-file-plus', tone: 'teal' },
  accepted: { icon: 'ti-hand-grab', tone: 'blue' },
  comment: { icon: 'ti-message-circle', tone: 'blue' },
  typology_changed: { icon: 'ti-tag', tone: 'violet' },
  reassigned: { icon: 'ti-arrows-exchange', tone: 'violet' },
  close_requested: { icon: 'ti-clock-check', tone: 'violet' },
  close_rejected: { icon: 'ti-alert-triangle', tone: 'red' },
  closed: { icon: 'ti-circle-check', tone: 'green' },
});

export function notificationVisual(event) {
  return NOTIFICATION_VISUALS[event] || { icon: 'ti-bell', tone: 'teal' };
}
