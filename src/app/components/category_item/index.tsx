import { View } from 'react-native';

import type { LanguageCode } from '../../i18n';
import { Category, CategoryType } from '../../utils/types';
import GridItem from '../grid_item';
import styles from './styles';

export type CategoryItemProps = Omit<Category, 'id' | 'itemLayout'> & {
  id?: string;
  language?: LanguageCode;
  onPress: (category: CategoryType) => void;
};

export default function CategoryItem({ type, title, description, image, language, onPress }: CategoryItemProps) {
  return (
    <View style={styles.container}>
      <GridItem title={title} description={description} image={image} language={language} onPress={() => onPress(type)} />
    </View>
  );
}