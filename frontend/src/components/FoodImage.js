import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

const optimizeCloudinaryUrl = (uri, width) => {
  if (typeof uri !== 'string' || !/^https?:\/\/res\.cloudinary\.com\//i.test(uri)) return uri;
  if (uri.includes('/s--')) return uri;

  const queryIndex = uri.indexOf('?');
  const path = queryIndex === -1 ? uri : uri.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : uri.slice(queryIndex);
  const marker = '/image/upload/';
  const uploadIndex = path.indexOf(marker);
  if (uploadIndex === -1) return uri;

  const remainingPath = path.slice(uploadIndex + marker.length);
  const firstSegment = remainingPath.split('/')[0];
  if (/^(?:a|ar|b|c|dpr|e|f|fl|g|h|l|o|q|r|t|u|w|x|y|z)_[^/]+(?:,|$)/i.test(firstSegment)) {
    return uri;
  }

  return `${path.slice(0, uploadIndex + marker.length)}f_auto,q_auto,w_${width},c_limit/${remainingPath}${query}`;
};

export default function FoodImage({ uri, width = 640, style, onDisplay, ...props }) {
  const [displayedUri, setDisplayedUri] = React.useState(null);
  const [isLoading, setIsLoading] = React.useState(true);

  return (
    <View style={[style, { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }]}>
      <Image
        source={{ uri: optimizeCloudinaryUrl(uri, width) }}
        style={{ width: '100%', height: '100%' }}
        cachePolicy="memory-disk"
        transition={160}
        contentFit="cover"
        onLoad={() => setIsLoading(false)}
        onDisplay={() => {
          setDisplayedUri(uri);
          setIsLoading(false);
          onDisplay?.();
        }}
        {...props}
      />
      {isLoading && (
        <View pointerEvents="none" className="absolute inset-0 items-center justify-center bg-[#F3EDE8]">
          <ActivityIndicator size="small" color="#B8520B" />
        </View>
      )}
    </View>
  );
}