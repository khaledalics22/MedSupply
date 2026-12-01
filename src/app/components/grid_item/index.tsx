import { Image, Text, TouchableOpacity, View } from 'react-native';
import type { LanguageCode } from '../../i18n';
import styles from './styles';

type GridItemProps = {
  title: string;
  description: string;
  image: string;
  language?: LanguageCode;
  onPress?: () => void;
};

export default function GridItem({ title, description, image, language, onPress }: GridItemProps) {
  const isArabic = language === 'ar';
  const textStyle = { textAlign: isArabic ? 'right' as const : 'left' as const, writingDirection: isArabic ? 'rtl' as const : 'ltr' as const };

  return (
    <TouchableOpacity style={styles.container} onPress={onPress} activeOpacity={0.7}>
      <View>
        <Image source={{ uri: image }} style={styles.image} />
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, textStyle]} numberOfLines={1}>{title}</Text>
        <Text style={[styles.description, textStyle]} numberOfLines={1}>{description}</Text>
      </View>
    </TouchableOpacity>
  );
}
