import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { Chip, SKINS, Sheet, skinStyle, ui } from '@/components/campaign/ui';
import { isArabic, labels, tr } from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { OnlineInfo, OnlineMessage } from '@/hooks/useCampaign';

/** Quick phrases: sent as keys, shown in each reader's language. */
const PHRASES = labels({
  ally: ['نتحالف ضد الأقوى؟', 'Ally against the strongest?'],
  peace: ['خلنا نسوي سلام.', "Let's make peace."],
  truce: ['هدنة؟', 'Truce?'],
  stop: ['وقف هجومك وإلا الحرب.', 'Stop attacking or it means war.'],
  help: ['ساعدني، أنا تحت الهجوم!', "Help, I'm under attack!"],
  trade: ['تبي نتبادل سلاح؟', 'Want to trade arms?'],
  next: ['أنت التالي.', "You're next."],
  gg: ['لعبة حلوة!', 'Good game!'],
});
const PHRASE_KEYS = Object.keys(PHRASES) as (keyof typeof PHRASES)[];

function body(message: OnlineMessage): string {
  if (message.phrase && message.phrase in PHRASES) return PHRASES[message.phrase as keyof typeof PHRASES];
  return message.text ?? '';
}

/** Messages arrived since the chat was last opened. */
function useUnread(online: OnlineInfo, open: boolean) {
  const [seenId, setSeenId] = useState(() => online.messages.at(-1)?.id ?? 0);
  const latest = online.messages.at(-1)?.id ?? 0;
  useEffect(() => {
    if (open) setSeenId(latest);
  }, [open, latest]);
  return online.messages.filter((message) => message.id > seenId && message.from !== online.myId);
}

/** HUD button with an unread dot; the newest message shows for a moment under the HUD. */
export function ChatButton({ online, top, onOpen, open }: { online: OnlineInfo; top: number; onOpen: () => void; open: boolean }) {
  const colors = useColors();
  const unread = useUnread(online, open);
  const [bubble, setBubble] = useState<OnlineMessage | null>(null);
  const shown = useRef(online.messages.at(-1)?.id ?? 0);
  useEffect(() => {
    const latest = online.messages.at(-1);
    if (!latest || latest.id <= shown.current) return;
    shown.current = latest.id;
    if (latest.from === online.myId || open) return;
    setBubble(latest);
    const timer = setTimeout(() => setBubble(null), 5000);
    return () => clearTimeout(timer);
  }, [online.messages, online.myId, open]);
  useEffect(() => {
    if (open) setBubble(null);
  }, [open]);
  return (
    <>
      <Pressable onPress={onOpen} style={({ pressed }) => [styles.hudButton, skinStyle(SKINS.secondary, pressed), pressed && styles.sunk]} accessibilityLabel={tr('الرسائل', 'Messages')}>
        <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.foreground} />
        {unread.length ? <View style={[styles.dot, { backgroundColor: colors.destructive }]} /> : null}
      </Pressable>
      {bubble ? (
        <Pressable onPress={onOpen} style={[styles.bubble, { top }]}>
          <Text style={styles.bubbleName} numberOfLines={1}>{bubble.fromName}{bubble.to ? tr(' (خاص)', ' (private)') : ''}</Text>
          <Text style={styles.bubbleText} numberOfLines={2}>{body(bubble)}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

export function ChatSheet({ online, visible, onClose }: { online: OnlineInfo; visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const [to, setTo] = useState<string | undefined>(undefined);
  const [text, setText] = useState('');
  const others = useMemo(() => online.players.filter((player) => player.id !== online.myId && !player.eliminated), [online.players, online.myId]);
  const names = useMemo(() => new Map(online.players.map((player) => [player.id, player.displayName])), [online.players]);
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (visible) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50);
  }, [visible, online.messages.length]);

  async function send(message: { phrase?: string; text?: string }) {
    if (await online.sendChat({ ...message, to })) setText('');
  }

  return (
    <Sheet visible={visible} title={tr('الرسائل', 'Messages')} onClose={onClose}>
      <ScrollView ref={scroll} style={styles.log} contentContainerStyle={{ gap: 6 }}>
        {online.messages.length ? online.messages.map((message) => {
          const mine = message.from === online.myId;
          return (
            <View key={message.id} style={[styles.line, mine && styles.lineMine]}>
              <Text style={[styles.lineName, { color: mine ? colors.primary : colors.mutedForeground }]} numberOfLines={1}>
                {mine ? tr('أنت', 'You') : message.fromName}
                {message.to ? ` → ${mine ? names.get(message.to) ?? '' : tr('لك (خاص)', 'you (private)')}` : ''}
              </Text>
              <Text style={[styles.lineText, { color: colors.foreground }]}>{body(message)}</Text>
            </View>
          );
        }) : (
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('لا رسائل بعد. فاوض، هدد، أو اعرض تحالفاً.', 'No messages yet. Negotiate, threaten, or offer an alliance.')}</Text>
        )}
      </ScrollView>
      {others.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label={tr('للجميع', 'Everyone')} active={!to} onPress={() => setTo(undefined)} />
          {others.map((player) => (
            <Chip key={player.id} label={player.displayName} active={to === player.id} onPress={() => setTo(player.id)} />
          ))}
        </ScrollView>
      ) : null}
      <View style={ui.wrap}>
        {PHRASE_KEYS.map((key) => (
          <Chip key={key} label={PHRASES[key]} active={false} onPress={() => void send({ phrase: key })} />
        ))}
      </View>
      <View style={styles.inputRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          maxLength={140}
          placeholder={tr('اكتب رسالة قصيرة', 'Write a short message')}
          placeholderTextColor="#6E7A8A"
          style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
          textAlign={isArabic() ? 'right' : 'left'}
          onSubmitEditing={() => text.trim() && void send({ text })}
          returnKeyType="send"
        />
        <Pressable
          onPress={() => text.trim() && void send({ text })}
          style={({ pressed }) => [styles.send, skinStyle(SKINS.primary, pressed), { opacity: text.trim() ? 1 : 0.4 }, pressed && styles.sunk]}
          accessibilityLabel={tr('إرسال', 'Send')}
        >
          <Ionicons name="send" size={15} color={SKINS.primary.text} style={isArabic() ? { transform: [{ scaleX: -1 }] } : undefined} />
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  hudButton: { width: 34, height: 34, borderRadius: 7, borderWidth: 1, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'center' },
  sunk: { borderBottomWidth: 1, paddingTop: 1 },
  dot: { position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: 4 },
  bubble: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 320,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(127, 179, 255, 0.5)',
    backgroundColor: 'rgba(14, 39, 71, 0.95)',
    zIndex: 19,
  },
  bubbleName: { color: '#7FB3FF', fontSize: 10, fontWeight: '800', textAlign: 'auto' },
  bubbleText: { color: '#E8EEF6', fontSize: 12, textAlign: 'auto' },
  log: { maxHeight: 180 },
  line: { alignSelf: 'flex-start', maxWidth: '88%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  lineMine: { alignSelf: 'flex-end', backgroundColor: 'rgba(127, 179, 255, 0.14)' },
  lineName: { fontSize: 9, fontWeight: '800', textAlign: 'auto' },
  lineText: { fontSize: 12, textAlign: 'auto' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 40, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.25)' },
  send: { width: 40, height: 40, borderRadius: 8, borderWidth: 1, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
