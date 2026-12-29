import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { BackHandler, Keyboard } from 'react-native';

/**
 * Handles Android's back button on this screen. `onBack` returns whether it did something; if not,
 * the system goes back. The press that dismisses the keyboard never gets here: the system swallows
 * it, and `onKeyboardHide` is called instead.
 */
export function useBackPress(onBack: () => boolean, onKeyboardHide: () => void) {
  // Screens opened over this one (trash, search) leave it mounted; their back presses aren't ours
  const focused = useIsFocused();
  const handleBack = useEffectEvent(() => focused && onBack());
  const handleKeyboardHide = useEffectEvent(() => {
    if (focused) onKeyboardHide();
  });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', handleBack);
    const keyboard = Keyboard.addListener('keyboardDidHide', handleKeyboardHide);
    return () => {
      back.remove();
      keyboard.remove();
    };
  }, []);
}
