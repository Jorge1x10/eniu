import { useQueryClient } from '@tanstack/react-query';
import { forwardRef, useImperativeHandle, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { MAX_PICTURES, ProductImagePicker, type DefaultKey, type PickedPicture } from '@/components/product-images';
import { Button } from '@/components/ui/button';
import { ChoiceField } from '@/components/ui/choice-field';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { TrashIcon } from '@/components/ui/icons';
import { SheetModal } from '@/components/ui/sheet-modal';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { appendImage } from '@/lib/image-file';
import type { Category, Product, ProductPicture } from '@/types/models';

export type ProductFormHandle = { open: (product?: Product) => void };

/**
 * Crear y editar un producto: fotos, nombre, precio, categoría, descripción y
 * disponibilidad. Se abre desde el detalle del menú con `ref.open(producto?)`.
 */
export const ProductFormSheet = forwardRef<ProductFormHandle, {
  businessId?: string;
  catalogueId?: string;
  categories: Category[];
  /** Se llama con el producto guardado (p. ej. para quitar un filtro que lo ocultaría). */
  onSaved?: (product: Product) => void;
}>(function ProductFormSheet({ businessId, catalogueId, categories, onSaved }, ref) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const queryClient = useQueryClient();
  const key = ['products', businessId, catalogueId] as const;
  const base = `businesses/${businessId}/catalogues/${catalogueId}/products`;
  const [editing, setEditing] = useState<Product | null>(null); const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [price, setPrice] = useState(''); const [available, setAvailable] = useState(true);
  const [existingPictures, setExistingPictures] = useState<ProductPicture[]>([]);
  const [pickedPictures, setPickedPictures] = useState<PickedPicture[]>([]);
  const [defaultKey, setDefaultKey] = useState<DefaultKey>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);

  function startEdit(product?: Product) {
    setEditing(product ?? null); setName(product?.name ?? ''); setDescription(product?.description ?? ''); setPrice(product?.price == null ? '' : String(product.price)); setAvailable(product?.is_available ?? true);
    setCategoryId(product?.category_id ?? null);
    const pictures = product?.pictures ?? [];
    setExistingPictures(pictures); setPickedPictures([]);
    setDefaultKey(pictures.find((picture) => picture.is_default)?.id ?? pictures[0]?.id ?? null);
    setError(''); setFormOpen(true);
  }

  async function save() {
    if (!name.trim()) { setError(t("Escribe el nombre del producto.")); return; }
    if (price && !/^\d+(?:\.\d{1,2})?$/.test(price)) { setError(t("Usa un precio válido con máximo dos decimales.")); return; }
    if (existingPictures.length + pickedPictures.length > MAX_PICTURES) { setError(t("Puedes agregar máximo {{limit}} imágenes.", { limit: MAX_PICTURES })); return; }
    setSaving(true); setError('');
    const fields = { name: name.trim(), description: description.trim(), price: price || null, category_id: categoryId, is_available: available };
    // Sólo se envía multipart cuando hay fotos nuevas o se quitó/reordenó alguna;
    // así una edición de texto sigue siendo un JSON simple.
    const removedPicture = editing ? existingPictures.length !== (editing.pictures?.length ?? 0) : false;
    const usesForm = pickedPictures.length > 0 || removedPicture;
    try {
      let data: { product: Product };
      if (usesForm) {
        const form = new FormData();
        Object.entries(fields).forEach(([field, value]) => form.append(field, value == null ? '' : String(value)));
        pickedPictures.forEach((picture) => appendImage(form, 'images', picture));
        if (editing) {
          form.append('keep_image_ids', JSON.stringify(existingPictures.map((picture) => picture.id)));
          if (defaultKey) form.append('default_image_key', defaultKey);
        } else if (defaultKey?.startsWith('new:')) {
          form.append('default_image_index', defaultKey.slice(4));
        }
        data = editing ? await api.patchForm<{ product: Product }>(`${base}/${editing.id}`, form) : await api.postForm<{ product: Product }>(base, form);
      } else {
        data = editing ? await api.patch<{ product: Product }>(`${base}/${editing.id}`, fields) : await api.post<{ product: Product }>(base, fields);
      }
      queryClient.setQueryData<{ products: Product[] }>(key, (current) => ({ products: editing ? (current?.products ?? []).map((item) => item.id === editing.id ? data.product : item) : [...(current?.products ?? []), data.product] }));
      onSaved?.(data.product);
      setFormOpen(false); setEditing(null); setExistingPictures([]); setPickedPictures([]); setDefaultKey(null);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : t("No fue posible guardar el producto.")); }
    finally { setSaving(false); }
  }
  // Eliminar vive dentro de la edición, con confirmación: ya no hay pulsación
  // larga escondida en la lista.
  function remove(product: Product) {
    confirmAction({
      title: t("¿Eliminar “{{name}}”?", { name: product.name }),
      message: t("Esta acción no se puede deshacer."),
      confirmLabel: t("Eliminar"),
      onConfirm: async () => {
        try {
          await api.delete(`${base}/${product.id}`);
          queryClient.setQueryData<{ products: Product[] }>(key, (current) => ({ products: (current?.products ?? []).filter((item) => item.id !== product.id) }));
          setFormOpen(false); setEditing(null);
        } catch (requestError) {
          setError(requestError instanceof Error ? requestError.message : t("No se pudo eliminar. Intenta nuevamente."));
        }
      },
    });
  }


  useImperativeHandle(ref, () => ({ open: startEdit }));
  const categoryOptions = [{ value: '', label: t("Sin categoría") }, ...categories.map((category) => ({ value: category.id, label: category.name }))];

  return (
      <SheetModal
        visible={formOpen}
        title={editing ? t("Editar producto") : t("Nuevo producto")}
        onClose={() => setFormOpen(false)}
        busy={saving}
        headerAction={editing ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Eliminar producto")} onPress={() => remove(editing)} disabled={saving} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <TrashIcon color={theme.danger} size={20} />
          </Pressable>
        ) : null}
      >
        <ProductImagePicker existing={existingPictures} picked={pickedPictures} defaultKey={defaultKey} onChangeExisting={setExistingPictures} onChangePicked={setPickedPictures} onChangeDefault={setDefaultKey} onError={setError} disabled={saving} />
        <FormField label={t("Nombre")} value={name} onChangeText={setName} maxLength={64} placeholder={t("Hamburguesa clásica")} />
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 0.8 }}>
            <FormField
              label={t("Precio")}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              placeholder="129.00"
              prefix={<Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>$</Text>}
            />
          </View>
          <View style={{ flex: 1.4 }}>
            <ChoiceField label={t("Categoría")} value={categoryId ?? ''} options={categoryOptions} searchLabel={t("Buscar categoría")} onChange={(value) => setCategoryId(value || null)} />
          </View>
        </View>
        <FormField label={t("Descripción · opcional")} value={description} onChangeText={setDescription} multiline placeholder={t("Ingredientes y detalles")} />
        <View style={{ ...cardStyle(theme, 18), paddingLeft: 16, paddingRight: 4, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{t("Disponible")}</Text>
            <Text style={{ color: theme.muted, fontSize: 13 }}>{available ? t("Tus clientes pueden pedirlo") : t("Se marca como agotado en tu menú")}</Text>
          </View>
          <EniuSwitch value={available} onValueChange={setAvailable} accessibilityLabel={t("Disponible")} />
        </View>
        <Feedback message={error} />
        <Button size="lg" loading={saving} onPress={save}>{t("Guardar producto")}</Button>
      </SheetModal>
  );
});
