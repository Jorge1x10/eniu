import { PropsWithChildren, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { CloseIcon } from '@/components/ui/icons';
import { useEniuTheme } from '@/constants/eniu-theme';

type Props = PropsWithChildren<{
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Mientras guarda no se puede cerrar: se perdería lo que va en camino. */
  busy?: boolean;
  /**
   * Línea corta sobre el título (p. ej. "Mesa 2 · 3 pedidos"). Con ella la
   * cabecera cambia: título grande a la izquierda y botón redondo de cerrar.
   */
  eyebrow?: string;
  /** Botón a la derecha de la cabecera clásica (p. ej. el bote de basura de "Editar producto"). */
  headerAction?: ReactNode;
}>;

/**
 * Hoja inferior para crear y editar: asa, "Cancelar" y el título. En iOS es
 * la hoja nativa (`formSheet`); en Android y web, un modal a pantalla
 * completa con la misma cabecera.
 */
export function SheetModal({ visible, title, onClose, busy = false, eyebrow, headerAction, children }: Props) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  return (
    <Modal visible={visible} animationType="slide" presentationStyle={ios ? 'formSheet' : undefined} onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={ios ? 'padding' : undefined} style={{ flex: 1, backgroundColor: theme.background }}>
        <View style={{ paddingTop: ios ? 8 : insets.top + 8, paddingHorizontal: 20, gap: 8 }}>
          <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: theme.border, alignSelf: 'center' }} />
          {eyebrow !== undefined ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>{eyebrow}</Text>
                <Text accessibilityRole="header" numberOfLines={1} style={{ color: theme.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{title}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Cerrar")}
                onPress={onClose}
                disabled={busy}
                style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.4 : pressed ? 0.7 : 1 })}
              >
                <CloseIcon color={theme.text} size={18} />
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
              <Pressable accessibilityRole="button" onPress={onClose} disabled={busy} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', opacity: busy ? 0.4 : 1 }}>
                <Text style={{ color: theme.muted, fontSize: 16, fontWeight: '600' }}>{t("Cancelar")}</Text>
              </Pressable>
              <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: theme.text, fontSize: 16, fontWeight: '800', marginRight: headerAction ? 0 : 64 }}>{title}</Text>
              {headerAction ? <View style={{ minWidth: 64, alignItems: 'flex-end' }}>{headerAction}</View> : null}
            </View>
          )}
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 16 }}>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
