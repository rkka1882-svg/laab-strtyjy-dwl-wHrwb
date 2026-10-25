import { StyleSheet, View, type ViewStyle } from 'react-native';

// The world is fictional, so every nation gets a made-up flag drawn from its id:
// a layout, two or three colours and an emblem, all picked by a stable hash.
const PALETTE = [
  '#C8102E', '#1F4E9C', '#F2C230', '#1E7B4A', '#FFFFFF', '#111827',
  '#E5732A', '#5B2C83', '#2BA3C9', '#7A1E2B', '#8BC34A', '#D9B26F',
];
const LAYOUTS = ['h2', 'h3', 'v2', 'v3', 'cross', 'canton', 'band', 'diagonal'] as const;
const EMBLEMS = ['disc', 'diamond', 'ring', 'square', 'none'] as const;

type Design = {
  layout: (typeof LAYOUTS)[number];
  emblem: (typeof EMBLEMS)[number];
  colors: [string, string, string, string];
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const designs = new Map<string, Design>();

/** The nation's flag design; the same id always yields the same flag. */
export function flagDesign(nationId: string): Design {
  let design = designs.get(nationId);
  if (design) return design;
  let h = hash(`flag:${nationId}`);
  const next = (n: number) => {
    const value = h % n;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return value;
  };
  const colors: string[] = [];
  while (colors.length < 4) {
    const color = PALETTE[next(PALETTE.length)];
    if (!colors.includes(color)) colors.push(color);
  }
  design = {
    layout: LAYOUTS[next(LAYOUTS.length)],
    emblem: EMBLEMS[next(EMBLEMS.length)],
    colors: colors as Design['colors'],
  };
  designs.set(nationId, design);
  return design;
}

function Field({ design, width, height }: { design: Design; width: number; height: number }) {
  const [a, b, c] = design.colors;
  const fill: ViewStyle = { position: 'absolute' };
  switch (design.layout) {
    case 'h2':
      return (
        <>
          <View style={[fill, { top: 0, left: 0, right: 0, height: height / 2, backgroundColor: a }]} />
          <View style={[fill, { bottom: 0, left: 0, right: 0, height: height / 2, backgroundColor: b }]} />
        </>
      );
    case 'h3':
      return (
        <>
          {[a, b, c].map((color, i) => (
            <View key={i} style={[fill, { top: (height / 3) * i, left: 0, right: 0, height: height / 3 + 0.5, backgroundColor: color }]} />
          ))}
        </>
      );
    case 'v2':
      return (
        <>
          <View style={[fill, { top: 0, bottom: 0, left: 0, width: width / 2, backgroundColor: a }]} />
          <View style={[fill, { top: 0, bottom: 0, right: 0, width: width / 2, backgroundColor: b }]} />
        </>
      );
    case 'v3':
      return (
        <>
          {[a, b, c].map((color, i) => (
            <View key={i} style={[fill, { top: 0, bottom: 0, left: (width / 3) * i, width: width / 3 + 0.5, backgroundColor: color }]} />
          ))}
        </>
      );
    case 'cross': {
      const bar = Math.max(2, height / 5);
      return (
        <>
          <View style={[fill, { top: 0, bottom: 0, left: 0, right: 0, backgroundColor: a }]} />
          <View style={[fill, { top: (height - bar) / 2, left: 0, right: 0, height: bar, backgroundColor: b }]} />
          <View style={[fill, { top: 0, bottom: 0, left: width * 0.32, width: bar, backgroundColor: b }]} />
        </>
      );
    }
    case 'canton':
      return (
        <>
          <View style={[fill, { top: 0, left: 0, right: 0, height: height / 2, backgroundColor: a }]} />
          <View style={[fill, { bottom: 0, left: 0, right: 0, height: height / 2, backgroundColor: b }]} />
          <View style={[fill, { top: 0, left: 0, width: width * 0.45, height: height / 2, backgroundColor: c }]} />
        </>
      );
    case 'band':
      return (
        <>
          <View style={[fill, { top: 0, bottom: 0, left: 0, right: 0, backgroundColor: a }]} />
          <View style={[fill, { top: height * 0.3, left: 0, right: 0, height: height * 0.4, backgroundColor: b }]} />
        </>
      );
    case 'diagonal': {
      const side = Math.hypot(width, height);
      return (
        <>
          <View style={[fill, { top: 0, bottom: 0, left: 0, right: 0, backgroundColor: a }]} />
          <View style={[fill, {
            width: side, height: side, left: width / 2, top: height / 2 - side / 2,
            backgroundColor: b, transform: [{ rotate: '45deg' }],
          }]} />
        </>
      );
    }
  }
}

function Emblem({ design, height }: { design: Design; height: number }) {
  const color = design.colors[3];
  const size = height * 0.42;
  const base: ViewStyle = { width: size, height: size, backgroundColor: color };
  switch (design.emblem) {
    case 'disc':
      return <View style={[base, { borderRadius: size / 2 }]} />;
    case 'ring':
      return <View style={[base, { borderRadius: size / 2, backgroundColor: 'transparent', borderWidth: Math.max(1.5, size / 5), borderColor: color }]} />;
    case 'diamond':
      return <View style={[base, { width: size * 0.8, height: size * 0.8, transform: [{ rotate: '45deg' }] }]} />;
    case 'square':
      return <View style={[base, { width: size * 0.75, height: size * 0.75 }]} />;
    case 'none':
      return null;
  }
}

/** The nation's fictional flag in a small rounded chip. */
export function NationFlag({ nationId, size = 30, border }: {
  nationId: string;
  size?: number;
  /** Kept for older call sites; the flag is drawn, not a font glyph. */
  fontSize?: number;
  border?: string;
}) {
  const design = flagDesign(nationId);
  const width = size;
  const height = Math.round(size * 0.7);
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 3.2, borderColor: border ?? 'rgba(255,255,255,0.18)' }]}>
      <View style={[styles.flag, { width, height, borderRadius: size / 8 }]}>
        <Field design={design} width={width} height={height} />
        <View style={styles.center} pointerEvents="none">
          <Emblem design={design} height={height} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 12, 18, 0.55)',
    borderWidth: 1,
    overflow: 'hidden',
  },
  flag: {
    overflow: 'hidden',
  },
  center: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
