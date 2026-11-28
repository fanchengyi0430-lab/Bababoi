import { Accents, Colors, Gradients } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** The colour tokens for the phone's current light or dark setting. */
export function useTheme() {
  const scheme = useColorScheme();
  return Colors[scheme === 'dark' ? 'dark' : 'light'];
}

/** The gradient colour stops for the phone's current light or dark setting. */
export function useGradients() {
  const scheme = useColorScheme();
  return Gradients[scheme === 'dark' ? 'dark' : 'light'];
}

/** The candy accent colours for the phone's current light or dark setting. */
export function useAccents() {
  const scheme = useColorScheme();
  return Accents[scheme === 'dark' ? 'dark' : 'light'];
}
