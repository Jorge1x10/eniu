import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProductFormSheet, type ProductFormHandle } from '@/components/product-form-sheet';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { ChevronLeftIcon, EyeIcon, GridIcon, ImageIcon, PaletteIcon, PlusIcon, QrIcon, StarIcon } from '@/components/ui/icons';
import { PlanNotice } from '@/components/ui/plan-notice';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys, deleteCatalogue, getCatalogue } from '@/features/catalogues/catalogue-api';
import { useProductQuickActions } from '@/features/catalogues/product-quick-actions';
import { currentLocale } from '@/i18n/formats';
import { visitsPath } from '@/lib/analytics-range';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { defaultPictureUrl } from '@/lib/product-image';
import type { Analytics, Catalogue, Category, Product } from '@/types/models';
import { useTranslation } from 'react-i18next';

const UNCATEGORIZED = 'uncategorized';
const SOLD_OUT = 'sold-out';

export default function CatalogueDetailScreen() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const queryClient = useQueryClient();
  const { catalogueId } = useLocalSearchParams<{ catalogueId: string }>();
  const { selectedBusiness } = useBusiness();
  const query = useQuery({ queryKey: catalogueKeys.detail(selectedBusiness?.id, catalogueId), queryFn: () => getCatalogue(selectedBusiness!.id, catalogueId), enabled: Boolean(selectedBusiness && catalogueId) });
  const catalogue = query.data?.catalogue;
  const base = `businesses/${selectedBusiness?.id}/catalogues/${catalogueId}`;
  const products = useQuery({ queryKey: ['products', selectedBusiness?.id, catalogueId], queryFn: () => api.get<{ products: Product[] }>(`${base}/products`), enabled: Boolean(selectedBusiness && catalogueId) });
  const categories = useQuery({ queryKey: ['categories', selectedBusiness?.id, catalogueId], queryFn: () => api.get<{ categories: Category[] }>(`${base}/categories`), enabled: Boolean(selectedBusiness && catalogueId) });
  const counts = { products: products.data?.products.length, categories: categories.data?.categories.length };
  const publication = useQuery({ queryKey: ['publication', selectedBusiness?.id, catalogueId] as const, queryFn: () => api.get<{ publication: { is_published: boolean; public_url?: string | null } }>(`${base}/publication`), enabled: Boolean(selectedBusiness && catalogueId) });
  const publicUrl = publication.data?.publication.is_published ? publication.data.publication.public_url : null;
  // El gratuito sólo tiene el resumen de 7 días: pedirle el informe de 30
  // devolvía 403 y la línea decía "0 vistas" aunque el menú sí tuviera visitas.
  const { analyticsScope, limits, isWithin } = usePlan();
  const form = useRef<ProductFormHandle>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const visitsScope = analyticsScope === 'full' ? 'full' : 'summary';
  const analytics = useQuery({ queryKey: ['analytics', visitsScope, selectedBusiness?.id, catalogueId, 30, selectedBusiness?.timezone], queryFn: () => api.get<Analytics>(visitsPath(visitsScope, selectedBusiness!.id, catalogueId, 30, selectedBusiness!.timezone)), enabled: Boolean(selectedBusiness && catalogueId) && analyticsScope !== 'none' });
  const [deleting, setDeleting] = useState(false);
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, 12);

  const productCount = counts.products ?? 0;
  const categoryCount = counts.categories ?? 0;
  const weekViews = (analytics.data?.visits_over_time ?? []).slice(-7).reduce((total, point) => total + Number(point.views || 0), 0);
  const metaLine = [
    productCount === 1 ? t("1 producto") : t("{{count}} productos", { count: productCount }),
    categoryCount === 1 ? t("1 categoría") : t("{{count}} categorías", { count: categoryCount }),
    analyticsScope === 'none' ? null
      : weekViews === 1 ? t("1 vista esta semana") : t("{{count}} vistas esta semana", { count: weekViews }),
  ].filter(Boolean).join(' · ');

  // Esta pantalla queda montada en el stack de Menús. Si el usuario cambia de
  // negocio desde otra pestaña, el menú abierto ya no pertenece al negocio
  // activo y la API responde 404; regresar a la lista evita ese callejón.
  const lastBusinessId = useRef(selectedBusiness?.id);
  useEffect(() => {
    const current = selectedBusiness?.id;
    if (lastBusinessId.current && current && lastBusinessId.current !== current) router.replace('/(tabs)/(menus)');
    lastBusinessId.current = current;
  }, [selectedBusiness?.id]);

  const notFound = query.isError && query.error instanceof ApiError && query.error.status === 404;

  async function togglePublication() {
    if (!selectedBusiness || !catalogue) return;
    const path = `businesses/${selectedBusiness.id}/catalogues/${catalogue.id}/${catalogue.is_published ? 'unpublish' : 'publish'}`;
    const data = await api.post<{ catalogue: Catalogue }>(path);
    queryClient.setQueryData(catalogueKeys.detail(selectedBusiness.id, catalogue.id), data);
    queryClient.invalidateQueries({ queryKey: catalogueKeys.all(selectedBusiness.id) });
    queryClient.invalidateQueries({ queryKey: ['publication', selectedBusiness.id, catalogue.id] });
  }

  // Se confirma antes de borrar: se lleva por delante los productos y las
  // categorías del menú, y no hay vuelta atrás.
  function confirmDelete() {
    if (!selectedBusiness || !catalogue || deleting) return;
    confirmAction({
      title: t("Eliminar «{{name}}»", { name: catalogue.name }),
      message: t("También se eliminan sus productos y categorías. Esta acción no se puede deshacer."),
      confirmLabel: t("Eliminar"),
      onConfirm: remove,
    });
  }

  async function remove() {
    if (!selectedBusiness || !catalogue) return;
    setDeleting(true);
    try {
      await deleteCatalogue(selectedBusiness.id, catalogue.id);
      queryClient.removeQueries({ queryKey: catalogueKeys.detail(selectedBusiness.id, catalogue.id) });
      queryClient.invalidateQueries({ queryKey: catalogueKeys.all(selectedBusiness.id) });
      router.replace('/(tabs)/(menus)');
    } catch (requestError) {
      setDeleting(false);
      Alert.alert(t("No se pudo eliminar"), requestError instanceof Error ? requestError.message : t("Inténtalo de nuevo."));
    }
  }

  function open(route: 'categories' | 'template' | 'promotions' | 'publication') {
    router.push({ pathname: `/(tabs)/(menus)/[catalogueId]/${route}`, params: { catalogueId } });
  }

  if (query.isLoading || notFound || query.isError || !catalogue) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, padding: 20, paddingTop: safeTop + 12 }}>
        {query.isLoading ? <LoadingState />
          : notFound ? <ErrorState message={t("Este menú ya no existe o pertenece a otro negocio.")} action={t("Volver a Menús")} onAction={() => router.replace('/(tabs)/(menus)')} />
          : <ErrorState message={t("No pudimos cargar este menú.")} error={query.error} onRetry={() => query.refetch()} />}
      </View>
    );
  }

  const published = catalogue.is_published;
  const productList = products.data?.products ?? [];
  const categoryList = categories.data?.categories ?? [];
  const atProductLimit = !isWithin(productList.length, limits.max_products_per_catalogue);
  const soldOut = productList.filter((product) => !product.is_available).length;
  const uncategorized = productList.filter((product) => !product.category_id).length;
  const chips = [
    { id: null as string | null, label: t("Todos · {{count}}", { count: productList.length }) },
    ...categoryList.map((category) => ({ id: category.id as string | null, label: category.name })),
    ...(uncategorized && categoryList.length ? [{ id: UNCATEGORIZED as string | null, label: t("Sin categoría") }] : []),
    // Lo agotado a la vista, para reponerlo de un toque.
    ...(soldOut ? [{ id: SOLD_OUT as string | null, label: t("Agotados · {{count}}", { count: soldOut }) }] : []),
  ];
  // En "Todos", en el orden de las categorías; lo que no tiene categoría, al final.
  const order = new Map(categoryList.map((category, index) => [category.id, index]));
  const shown = (filter === SOLD_OUT ? productList.filter((product) => !product.is_available)
    : filter ? productList.filter((product) => (product.category_id ?? UNCATEGORIZED) === filter) : productList)
    .slice().sort((a, b) => (order.get(a.category_id ?? '') ?? 999) - (order.get(b.category_id ?? '') ?? 999));
  const currency = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: selectedBusiness?.currency || 'MXN' });
  const publicPath = publicUrl ? publicUrl.replace(/^https?:\/\//, '') : null;
  const dark = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FFFFFF' };

  const tiles = [
    { key: 'template' as const, label: t("Diseño y plantilla"), sub: t("Colores y tipografía"), icon: <PaletteIcon color={theme.onYellow} size={18} /> },
    { key: 'publication' as const, label: t("QR y enlace"), sub: publicPath ?? t("Sin publicar"), icon: <QrIcon color={theme.onYellow} size={18} /> },
    { key: 'categories' as const, label: t("Categorías"), sub: categoryList.length === 1 ? t("1 categoría") : t("{{count}} categorías", { count: categoryList.length }), icon: <GridIcon color={theme.onYellow} size={18} /> },
    { key: 'promotions' as const, label: t("Promociones"), sub: t("Descuentos y destacados"), icon: <StarIcon color={theme.onYellow} size={17} /> },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: safeTop + 8, paddingBottom: 32, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Volver a Menús")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/(menus)'))} style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <ChevronLeftIcon color={theme.text} size={18} />
          </Pressable>
          <Text selectable accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{catalogue.name}</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityState={{ disabled: !publicUrl }}
            disabled={!publicUrl}
            onPress={() => { if (publicUrl) Linking.openURL(publicUrl); }}
            style={({ pressed }) => ({ ...cardStyle(theme, 18), height: 36, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: !publicUrl ? 0.45 : pressed ? 0.7 : 1 })}
          >
            <EyeIcon color={theme.text} size={15} />
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '800' }}>{t("Ver como cliente")}</Text>
          </Pressable>
        </View>
        {metaLine ? <Text style={{ color: theme.muted, fontSize: 14, marginTop: -10 }}>{metaLine}</Text> : null}

        <View style={{ ...cardStyle(theme, 18), paddingVertical: 12, paddingRight: 12, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{published ? t("Menú publicado") : t("Menú oculto")}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{published ? t("Tus clientes lo ven al escanear el QR") : t("Nadie lo ve hasta que lo actives")}</Text>
          </View>
          <EniuSwitch value={published} onValueChange={togglePublication} accessibilityLabel={t("Menú publicado")} />
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {tiles.map((tile) => (
            <Pressable
              key={tile.key}
              accessibilityRole="button"
              accessibilityLabel={`${tile.label}, ${tile.sub}`}
              onPress={() => open(tile.key)}
              style={({ pressed }) => ({ ...cardStyle(theme, 18), flexBasis: '47%', flexGrow: 1, padding: 14, gap: 10, opacity: pressed ? 0.75 : 1 })}
            >
              <View style={{ width: 36, height: 36, borderRadius: 11, borderCurve: 'continuous', backgroundColor: theme.yellow, alignItems: 'center', justifyContent: 'center' }}>{tile.icon}</View>
              <View style={{ gap: 1 }}>
                <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{tile.label}</Text>
                <Text numberOfLines={1} ellipsizeMode="middle" style={{ color: theme.muted, fontSize: 12 }}>{tile.sub}</Text>
              </View>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{t("Productos")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Nuevo producto")}
            accessibilityState={{ disabled: atProductLimit }}
            disabled={atProductLimit}
            onPress={() => form.current?.open()}
            style={({ pressed }) => ({ height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: dark.backgroundColor, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: atProductLimit ? 0.4 : pressed ? 0.8 : 1 })}
          >
            <PlusIcon color={dark.color} size={14} />
            <Text style={{ color: dark.color, fontSize: 14, fontWeight: '800' }}>{t("Nuevo")}</Text>
          </Pressable>
        </View>

        {productList.length && chips.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -20, marginTop: -4 }}>
            <View style={{ width: 12 }} />
            {chips.map((chip) => {
              const on = filter === chip.id;
              return (
                <Pressable
                  key={chip.id ?? 'all'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setFilter(chip.id)}
                  style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 99, backgroundColor: on ? dark.backgroundColor : theme.surfaceAlt, opacity: pressed ? 0.75 : 1 })}
                >
                  <Text style={{ color: on ? dark.color : theme.text, fontSize: 13, fontWeight: on ? '800' : '600' }}>{chip.label}</Text>
                </Pressable>
              );
            })}
            <View style={{ width: 12 }} />
          </ScrollView>
        ) : null}

        {atProductLimit ? <PlanNotice message={t("Tu plan actual permite hasta {{limit}} productos por menú.", { limit: limits.max_products_per_catalogue })} /> : null}

        {products.isLoading ? <LoadingState /> : products.isError ? <ErrorState message={t("No pudimos cargar los productos.")} error={products.error} onRetry={() => products.refetch()} /> : shown.length ? (
          <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
            {shown.map((product, index) => (
              <ProductRow key={product.id} product={product} currency={currency} businessId={selectedBusiness?.id} catalogueId={catalogueId} divider={index > 0} onEdit={() => form.current?.open(product)} />
            ))}
          </View>
        ) : productList.length ? (
          <Text style={{ color: theme.muted, fontSize: 14, textAlign: 'center', paddingVertical: 12 }}>{t("No hay productos con este filtro.")}</Text>
        ) : (
          <EmptyState title={t("Sin productos")} description={t("Agrega el primer producto de este menú.")} action={t("Crear producto")} onAction={() => form.current?.open()} />
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Eliminar el menú {{name}}", { name: catalogue.name })}
          onPress={confirmDelete}
          disabled={deleting}
          style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8, opacity: deleting ? 0.6 : pressed ? 0.6 : 1 })}
        >
          {deleting ? <ActivityIndicator color={theme.danger} /> : null}
          <Text style={{ color: theme.danger, fontSize: 15, fontWeight: '700' }}>{deleting ? t("Eliminando…") : t("Eliminar menú")}</Text>
        </Pressable>
      </ScrollView>
      <ProductFormSheet
        ref={form}
        businessId={selectedBusiness?.id}
        catalogueId={catalogueId}
        categories={categoryList}
        // Guardar en una categoría distinta de la filtrada dejaba el producto fuera de la lista.
        onSaved={(product) => { if (filter && (product.category_id ?? UNCATEGORIZED) !== filter) setFilter(null); }}
      />
    </View>
  );
}

/** Fila de producto: tocarla edita; la etiqueta de estado cambia la disponibilidad. */
function ProductRow({ product, currency, businessId, catalogueId, onEdit, divider }: { product: Product; currency: Intl.NumberFormat; businessId?: string; catalogueId?: string; onEdit: () => void; divider: boolean }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { toggleAvailable } = useProductQuickActions(businessId, catalogueId);
  const uri = defaultPictureUrl(product);
  const price = product.price == null ? t("Sin precio") : currency.format(Number(product.price));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: divider ? 1 : 0, borderTopColor: theme.border }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Editar {{name}}", { name: product.name })} onPress={onEdit} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}>
        {uri ? (
          <Image source={{ uri }} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: theme.surfaceAlt }} contentFit="cover" transition={150} />
        ) : (
          <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><ImageIcon color={theme.muted} size={18} /></View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{product.name}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>{product.category?.name ?? ' '}</Text>
        </View>
      </Pressable>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{price}</Text>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: product.is_available }}
          accessibilityLabel={t("{{name}} disponible", { name: product.name })}
          onPress={() => toggleAvailable(product)}
          hitSlop={8}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={{ color: product.is_available ? theme.success : theme.danger, fontSize: 12, fontWeight: '700' }}>{product.is_available ? t("Disponible") : t("Agotado")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
