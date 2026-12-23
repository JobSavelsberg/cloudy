import { Image, type ImageSource } from 'expo-image';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withDecay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

/**
 * An image filling `width` × `height`, that zooms with a pinch (around the fingers) or a double
 * tap, and pans while zoomed. Not zoomed, horizontal swipes are left to the pager around it.
 */
export function ZoomableImage({
  source,
  placeholder,
  width,
  height,
  onZoomedChange,
  onTap,
  onError,
}: {
  source: ImageSource;
  placeholder?: ImageSource | null;
  width: number;
  height: number;
  /** Zoomed in or back out: the pager should stop or start swiping. */
  onZoomedChange: (zoomed: boolean) => void;
  onTap: () => void;
  onError?: () => void;
}) {
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Where a gesture started from
  const start = useSharedValue({ scale: 1, x: 0, y: 0, focalX: 0, focalY: 0 });
  // The picture's size on screen at scale 1 (contain-fit), once it has loaded
  const content = useSharedValue({ width, height });
  const zoomed = useDerivedValue(() => scale.value > 1.01);

  useAnimatedReaction(
    () => zoomed.value,
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(onZoomedChange, now);
    },
  );

  /** How far the picture may move at `s` before an edge comes into view. */
  const bounds = (s: number) => {
    'worklet';
    return { x: Math.max(0, (content.value.width * s - width) / 2), y: Math.max(0, (content.value.height * s - height) / 2) };
  };
  const clamp = (v: number, max: number) => {
    'worklet';
    return Math.min(max, Math.max(-max, v));
  };
  /** Zooms to `s`, keeping the point under (focalX, focalY) where it is. */
  const zoomTo = (s: number, focalX: number, focalY: number, from = { scale: scale.value, x: x.value, y: y.value }) => {
    'worklet';
    // Focal point relative to the centre, which the scale transform works around
    const fx = focalX - width / 2;
    const fy = focalY - height / 2;
    const ratio = s / from.scale;
    return { x: fx - ratio * (fx - from.x), y: fy - ratio * (fy - from.y) };
  };
  /** Back within bounds after a gesture, animated. */
  const settle = () => {
    'worklet';
    if (scale.value < 1) scale.value = withTiming(1);
    const max = bounds(Math.max(1, scale.value));
    x.value = withTiming(clamp(x.value, max.x));
    y.value = withTiming(clamp(y.value, max.y));
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      start.value = { scale: scale.value, x: x.value, y: y.value, focalX: e.focalX, focalY: e.focalY };
    },
    onUpdate: (e) => {
      // A little past the limits while pinching, springing back after
      const s = Math.min(MAX_SCALE * 1.2, Math.max(0.8, start.value.scale * e.scale));
      const moved = zoomTo(s, start.value.focalX, start.value.focalY, start.value);
      scale.value = s;
      // Follow the fingers if they move while pinching
      x.value = moved.x + (e.focalX - start.value.focalX);
      y.value = moved.y + (e.focalY - start.value.focalY);
    },
    onDeactivate: () => {
      if (scale.value > MAX_SCALE) {
        const back = zoomTo(MAX_SCALE, width / 2, height / 2);
        scale.value = withTiming(MAX_SCALE);
        x.value = withTiming(clamp(back.x, bounds(MAX_SCALE).x));
        y.value = withTiming(clamp(back.y, bounds(MAX_SCALE).y));
      } else settle();
    },
  });

  const pan = usePanGesture({
    enabled: zoomed,
    minPointers: 1,
    maxPointers: 1,
    onBegin: () => {
      start.value = { ...start.value, x: x.value, y: y.value };
    },
    onUpdate: (e) => {
      x.value = start.value.x + e.translationX;
      y.value = start.value.y + e.translationY;
    },
    onDeactivate: (e) => {
      const max = bounds(scale.value);
      x.value = withDecay({ velocity: e.velocityX, clamp: [-max.x, max.x] });
      y.value = withDecay({ velocity: e.velocityY, clamp: [-max.y, max.y] });
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      if (zoomed.value) {
        scale.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
        return;
      }
      const to = zoomTo(DOUBLE_TAP_SCALE, e.x, e.y, { scale: 1, x: 0, y: 0 });
      const max = bounds(DOUBLE_TAP_SCALE);
      scale.value = withTiming(DOUBLE_TAP_SCALE);
      x.value = withTiming(clamp(to.x, max.x));
      y.value = withTiming(clamp(to.y, max.y));
    },
  });

  const singleTap = useTapGesture({
    onActivate: () => {
      scheduleOnRN(onTap);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, useExclusiveGestures(doubleTap, singleTap));

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]}>
        <Image
          source={source}
          placeholder={placeholder}
          placeholderContentFit="contain"
          contentFit="contain"
          transition={150}
          style={{ width, height }}
          onLoad={(e) => {
            const fit = Math.min(width / e.source.width, height / e.source.height);
            content.value = { width: e.source.width * fit, height: e.source.height * fit };
          }}
          onError={onError}
        />
      </Animated.View>
    </GestureDetector>
  );
}
