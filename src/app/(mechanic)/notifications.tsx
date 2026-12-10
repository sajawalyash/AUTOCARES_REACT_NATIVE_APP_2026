import { NotificationsScreenView } from '../../components/notifications-screen-view';

export default function MechanicNotifications() {
  return (
    <NotificationsScreenView
      title="Job Notifications"
      subtitle="Live dispatch alerts & customer requests"
      emptyMessage="No notifications yet. You will be alerted when new jobs arrive."
    />
  );
}
