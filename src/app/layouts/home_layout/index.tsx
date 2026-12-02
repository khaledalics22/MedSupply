import { useMemo } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AppHeader from "../../components/app_header";
import CategoryItem from "../../components/category_item";
import SearchBar from "../../components/search_bar";
import { t, type LanguageCode } from "../../i18n";
import { CategoryType } from "../../utils/types";
import styles from "./styles";

type HomeProps = {
  language: LanguageCode;
  notificationsCount?: number;
  onLanguageChange: (language: LanguageCode) => void;
  onCategorySelected: (type: CategoryType) => void;
  onNotificationsPress?: () => void;
  onSearchPress?: () => void;
};

export default function Home({
  language,
  notificationsCount = 0,
  onLanguageChange,
  onCategorySelected,
  onNotificationsPress,
  onSearchPress,
}: HomeProps) {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const columnCount = screenWidth >= 900 ? 4 : screenWidth >= 600 ? 3 : 2;
  const gap = 12;
  const horizontalPadding = 16;
  const cardWidth = (screenWidth - horizontalPadding * 2 - gap * (columnCount - 1)) / columnCount;

  const categories = useMemo(() => {
    const categories = [
      {
        id: "1",
        type: CategoryType.Specialty,
        titleKey: "homeSpecialtiesTitle",
        descriptionKey: "homeSpecialtiesDescription",
        image: "https://picsum.photos/seed/medicines/100",
        route: "specialties",
        sortOrder: 1,
        itemLayout: "grid",
        isActive: true,
      },
      {
        id: "2",
        type: CategoryType.BestPrices,
        titleKey: "homeBestPricesTitle",
        descriptionKey: "homeBestPricesDescription",
        image: "https://picsum.photos/seed/equipment/100",
        route: "best-prices",
        sortOrder: 2,
        itemLayout: "list",
        isActive: true,
      },
      {
        id: "3",
        type: CategoryType.Manufacturers,
        titleKey: "homeManufacturersTitle",
        descriptionKey: "homeManufacturersDescription",
        image: "https://picsum.photos/seed/supplies/100",
        route: "manufacturers",
        sortOrder: 3,
        itemLayout: "grid",
        isActive: true,
      },
      {
        id: "4",
        type: CategoryType.Stores,
        titleKey: "homeStoresTitle",
        descriptionKey: "homeStoresDescription",
        image: "https://picsum.photos/seed/devices/100",
        route: "stores",
        sortOrder: 4,
        itemLayout: "grid",
        isActive: true,
      },
      {
        id: "5",
        type: CategoryType.Cosmetics,
        titleKey: "homeCosmeticsTitle",
        descriptionKey: "homeCosmeticsDescription",
        image: "https://picsum.photos/seed/cosmetics/100",
        route: "cosmetics",
        sortOrder: 5,
        itemLayout: "list",
        isActive: true,
      },
    ] as const;

    return categories
      .map((category) => ({
        ...category,
        title: t(category.titleKey, language),
        description: t(category.descriptionKey, language),
      }))
      ;
  }, [language]);

  return (
    <View style={[styles.container, { flex: 1 }]}>
      <View style={styles.header}>
        <AppHeader
          title="MedSupply"
          language={language}
          onLanguageToggle={() => onLanguageChange(language === "en" ? "ar" : "en")}
          onNotificationsPress={onNotificationsPress}
          notificationsCount={notificationsCount}
        />
        <SearchBar
          placeholder={t("searchProducts", language)}
          placeholderTextColor="rgba(255,255,255,0.8)"
          onPress={onSearchPress}
          language={language}
        />
      </View>

      <FlatList
        style={{ flex: 1 }}
        key={`${language}-${columnCount}`}
        data={categories}
        numColumns={columnCount}
        keyExtractor={(item) => item.id}
        columnWrapperStyle={[styles.row, { flexDirection: language === "ar" ? "row-reverse" : "row", gap }]}
        contentContainerStyle={[styles.grid, { paddingBottom: 16 + insets.bottom + 62 }]}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth }}>
            <CategoryItem
              type={item.type}
              title={item.title}
              description={item.description}
              image={item.image}
              language={language}
              onPress={onCategorySelected}
            />
          </View>
        )}
      />
    </View>
  );
}
