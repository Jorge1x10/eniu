import { ComponentProps, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FormField } from '@/components/ui/form-field';
import { CheckIcon, EyeIcon } from '@/components/ui/icons';
import { useEniuTheme } from '@/constants/eniu-theme';

/** La regla del backend: de 8 a 128 caracteres. */
export const MIN_PASSWORD_LENGTH = 8;

type Props = Omit<ComponentProps<typeof FormField>, 'icon' | 'trailing' | 'secureTextEntry' | 'hint'> & {
  /** Muestra debajo "Mínimo 8 caracteres", con palomita verde cuando ya se cumple. */
  showRequirement?: boolean;
};

export function PasswordField({ showRequirement, ...props }: Props) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [visible, setVisible] = useState(false);
  const met = (props.value ?? '').length >= MIN_PASSWORD_LENGTH;
  const tone = met ? theme.success : theme.muted;

  return (
    <FormField
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? t("Ocultar contraseña") : t("Mostrar contraseña")}
          accessibilityState={{ checked: visible }}
          onPress={() => setVisible((current) => !current)}
          style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <EyeIcon color={visible ? theme.text : theme.muted} size={20} />
        </Pressable>
      )}
      hint={showRequirement ? (
        <View
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${t("Mínimo 8 caracteres")}${met ? `: ${t("cumplido")}` : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          {/* Sin palomita el renglón conserva el alto: el formulario no salta. */}
          <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
            {met ? <CheckIcon color={tone} size={12} /> : <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: tone }} />}
          </View>
          <Text style={{ color: tone, fontSize: 13, fontWeight: '600' }}>{t("Mínimo 8 caracteres")}</Text>
        </View>
      ) : undefined}
    />
  );
}
