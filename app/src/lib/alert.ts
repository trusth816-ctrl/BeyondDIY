import { Alert as NativeAlert, Platform, type AlertButton } from 'react-native';

/**
 * One alert for phone and web.
 * On phones this is the normal pop-up. In a web browser React Native's Alert does
 * nothing, so we use the browser's own confirm/alert boxes instead.
 */
function webAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  const text = message ? `${title}\n\n${message}` : title;
  const list = buttons ?? [];
  const cancel = list.find((b) => b.style === 'cancel');
  const actions = list.filter((b) => b.style !== 'cancel');

  if (actions.length === 0 || (actions.length === 1 && !cancel)) {
    window.alert(text);
    void (actions[0] ?? cancel)?.onPress?.();
    return;
  }
  // "OK" runs the action, "Cancel" runs the cancel button. With several actions, ask about each in turn.
  for (const a of actions) {
    const prompt = actions.length === 1 ? `${text}\n\nPress OK to ${(a.text ?? 'continue').toLowerCase()}.` : `${text}\n\n${a.text}?`;
    if (window.confirm(prompt)) {
      void a.onPress?.();
      return;
    }
  }
  void cancel?.onPress?.();
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    if (Platform.OS === 'web') webAlert(title, message, buttons);
    else NativeAlert.alert(title, message, buttons);
  },
};
