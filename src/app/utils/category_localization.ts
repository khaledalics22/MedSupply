import { t, type LanguageCode } from '../i18n';

const CATEGORIES: Record<string, { nameKey: string; descriptionKey: string; enName: string; arName: string; enDescription: string; arDescription: string }> = {
  baby: { nameKey: 'categoryBaby', descriptionKey: 'categoryBabyDescription', enName: 'Baby', arName: 'طفل', enDescription: 'Baby care products', arDescription: 'منتجات العناية بالطفل' },
  beauty: { nameKey: 'categoryBeauty', descriptionKey: 'categoryBeautyDescription', enName: 'Beauty', arName: 'الجمال', enDescription: 'Cosmetics and personal care', arDescription: 'مستحضرات التجميل والعناية الشخصية' },
  elderly: { nameKey: 'categoryElderly', descriptionKey: 'categoryElderlyDescription', enName: 'Elderly', arName: 'كبار السن', enDescription: 'Care products for elderly needs', arDescription: 'منتجات العناية بكبار السن' },
  general: { nameKey: 'categoryGeneral', descriptionKey: 'categoryGeneralDescription', enName: 'General', arName: 'عام', enDescription: 'General pharmacy products', arDescription: 'منتجات صيدلية عامة' },
  health: { nameKey: 'categoryHealth', descriptionKey: 'categoryHealthDescription', enName: 'Health', arName: 'الصحة', enDescription: 'Health and wellness products', arDescription: 'منتجات الصحة والعافية' },
  medical: { nameKey: 'categoryMedical', descriptionKey: 'categoryMedicalDescription', enName: 'Medical', arName: 'طبي', enDescription: 'Medical devices and supplies', arDescription: 'منتجات طبية ومستلزمات قياس' },
  supplements: { nameKey: 'categorySupplements', descriptionKey: 'categorySupplementsDescription', enName: 'Supplements', arName: 'المكملات', enDescription: 'Nutritional and pharmaceutical supplements', arDescription: 'مكملات غذائية ومنتجات دوائية' },
};

export function getLocalizedCategoryName(categoryId: string, language: LanguageCode, fallback?: string) {
  const category = CATEGORIES[categoryId];
  if (!category) return fallback ?? categoryId;
  const translated = t(category.nameKey as never, language);
  return translated === category.nameKey ? (language === 'ar' ? category.arName : category.enName) : translated;
}

export function getLocalizedCategoryDescription(categoryId: string, language: LanguageCode, fallback?: string) {
  const category = CATEGORIES[categoryId];
  if (!category) return fallback ?? '';
  const translated = t(category.descriptionKey as never, language);
  return translated === category.descriptionKey ? (language === 'ar' ? category.arDescription : category.enDescription) : translated;
}
