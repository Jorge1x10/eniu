import { ReactNode, Ref, useState } from 'react';
import { Text, TextInput, TextInputProps, useColorScheme, View } from 'react-native';

import { useEniuTheme } from '@/constants/eniu-theme';

type Props = TextInputProps & {
  label: string;
  error?: string;
  ref?: Ref<TextInput>;
  /** Ícono a la izquierda del texto. */
  icon?: ReactNode;
  /** Control a la derecha, p. ej. el botón para mostrar la contraseña. */
  trailing?: ReactNode;
  /** Bloque pegado a la izquierda con fondo propio, p. ej. "MX +52". */
  prefix?: ReactNode;
  /** Va en la fila del label, alineado a la derecha. */
  labelAccessory?: ReactNode;
  /** Ayuda breve debajo del campo, o un nodo propio (p. ej. un requisito con palomita). */
  hint?: ReactNode;
  /** Alto del campo de una línea (por defecto 52). */
  fieldHeight?: number;
  /** El dato principal de la pantalla (el nombre del negocio): 56 de alto y texto de 18. */
  large?: boolean;
  /** Borde de error sin mensaje: el mensaje lo pinta la pantalla en otro lugar. */
  invalid?: boolean;
};

/**
 * Campo de texto con su etiqueta siempre visible. Mismo aspecto en toda la
 * app: 52 de alto, radio 14 y un borde de 1.5 que se oscurece al enfocar. El
 * grosor del borde no cambia al enfocar, así el formulario no se mueve.
 */
export function FormField({ label, error, multiline, ref, icon, trailing, prefix, labelAccessory, hint, fieldHeight = 52, large, invalid, onFocus, onBlur, ...props }: Props) {
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const [focused, setFocused] = useState(false);
  const height = large ? 56 : fieldHeight;

  const borderColor = error || invalid ? theme.danger : focused ? (isDark ? theme.yellow : theme.text) : theme.fieldBorder;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ flexShrink: 1, color: theme.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
        {labelAccessory}
      </View>
      <View
        style={{
          flexDirection: 'row', alignItems: multiline ? 'stretch' : 'center', height: multiline ? undefined : height, minHeight: multiline ? 100 : undefined,
          borderRadius: 14, borderCurve: 'continuous', borderWidth: 1.5, borderColor, backgroundColor: theme.field, overflow: 'hidden',
        }}
      >
        {prefix ? (
          <View style={{ alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: theme.surfaceAlt, borderRightWidth: 1, borderRightColor: theme.border }}>
            {prefix}
          </View>
        ) : null}
        {icon ? <View style={{ paddingLeft: 14 }}>{icon}</View> : null}
        <TextInput
          {...props}
          ref={ref}
          multiline={multiline}
          accessibilityLabel={props.accessibilityLabel ?? label}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          placeholderTextColor={theme.muted}
          style={{
            flex: 1, alignSelf: 'stretch', color: theme.text, fontSize: large ? 18 : 16, fontWeight: large ? '600' : '400',
            paddingVertical: multiline ? 12 : 0, textAlignVertical: multiline ? 'top' : 'center',
            paddingLeft: icon ? 10 : 16, paddingRight: trailing ? 4 : 16,
          }}
        />
        {trailing}
      </View>
      {error ? <Text selectable style={{ color: theme.danger, fontSize: 13 }}>{error}</Text> : null}
      {typeof hint === 'string' ? <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{hint}</Text> : hint ?? null}
    </View>
  );
}
