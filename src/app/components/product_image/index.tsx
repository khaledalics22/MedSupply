import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';

export default function ProductImage({ uri, style }: { uri?: string | null; style?: StyleProp<ImageStyle> }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const validUri = uri && /^https?:\/\//i.test(uri) ? uri : undefined;
  if (!validUri || failed) {
    return (
      <View style={[styles.placeholder, style]}>
        <Ionicons name="cube-outline" size={38} color="#94A3B8" />
      </View>
    );
  }
  return <Image source={{ uri: validUri }} style={style} resizeMode="cover" onError={() => setFailed(true)} />;
}

const styles = StyleSheet.create({
  placeholder: { backgroundColor: '#EEF3F8', alignItems: 'center', justifyContent: 'center' },
});
