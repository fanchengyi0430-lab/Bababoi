import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ExpandableTextProps = {
  text: string;
  /** How many lines show before "Show all". */
  collapsedLines?: number;
  themeColor?: ThemeColor;
};

/**
 * A block of text someone typed. Web addresses in it can be tapped, and when it is long it
 * shows only the first few lines with a "Show all" / "Show less" switch.
 */
export function ExpandableText({ text, collapsedLines = 3, themeColor = 'text' }: ExpandableTextProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  // Roughly "more than fits in the collapsed lines". (Measuring the real line count is not
  // possible the same way on phones and in a browser, so this goes by length.)
  const long = text.length > collapsedLines * 45 || text.split('\n').length > collapsedLines;

  return (
    <View style={styles.wrapper}>
      <ThemedText themeColor={themeColor} numberOfLines={long && !expanded ? collapsedLines : undefined}>
        {splitLinks(text).map(({ text: piece, href }, index) =>
          href ? (
            <ThemedText
              key={index}
              accessibilityRole="link"
              onPress={() => Linking.openURL(href).catch(() => undefined)}
              style={[styles.link, { color: theme.accent }]}>
              {piece}
            </ThemedText>
          ) : (
            piece
          ),
        )}
      </ThemedText>

      {long && (
        <Pressable
          accessibilityRole="button"
          aria-expanded={expanded}
          onPress={() => setExpanded((shown) => !shown)}
          hitSlop={8}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
          <ThemedText type="smallBold" themeColor="accent">
            {expanded ? 'Show less' : 'Show all'}
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
}

type Part = { text: string; href?: string };

/**
 * Cuts text into plain pieces and web addresses. Anything starting with http://, https:// or
 * www. counts, exactly as typed (it is not checked); a full stop or bracket right after it is
 * left out of the link.
 */
function splitLinks(text: string): Part[] {
  const parts: Part[] = [];
  const pattern = /(?:https?:\/\/|www\.)[^\s]+/gi;
  let from = 0;

  for (const match of text.matchAll(pattern)) {
    const link = match[0].replace(/[.,;:!?)\]}'"]+$/, '');
    const at = match.index;
    if (at > from) {
      parts.push({ text: text.slice(from, at) });
    }
    parts.push({ text: link, href: /^https?:\/\//i.test(link) ? link : `https://${link}` });
    from = at + link.length;
  }
  if (from < text.length) {
    parts.push({ text: text.slice(from) });
  }
  return parts;
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'flex-start',
    gap: 2,
  },
  link: {
    textDecorationLine: 'underline',
  },
  toggle: {
    paddingVertical: 2,
  },
  pressed: {
    opacity: 0.6,
  },
});
