import { memo } from 'react';
import { pageOf } from '../printLayout.mjs';
import { LINE_WIDTH, shapeOf } from './shapes.mjs';
import { QrArt } from './QrArt.jsx';

// Draws one page of a customer design. Sizes are in cqw (percent of the page
// width), so the same markup works as the editor, a preview or a thumbnail.

const photoUrl = (url, width) => url.replace('/image/upload/', `/image/upload/c_limit,w_${width},q_auto,f_auto/`);

export function boxStyle(b) {
  return {
    left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: b.t ? `${b.h}cqw` : undefined,
    transform: `translate(-50%, -50%) rotate(${b.rot}deg)`,
  };
}

const EFFECT = {
  shadow: (c) => ({ textShadow: `.06em .06em 0 ${c || '#9a9a9a'}` }),
  lift: () => ({ textShadow: '0 .05em .22em rgba(0,0,0,.5)' }),
  glow: (c) => ({ textShadow: `0 0 .12em ${c || '#ffd60a'}, 0 0 .35em ${c || '#ffd60a'}` }),
  hollow: (_c, color) => ({ WebkitTextStroke: `.035em ${color}`, WebkitTextFillColor: 'transparent' }),
};

export function textStyle(b, font) {
  const color = b.color || '#202020';
  return {
    fontSize: `${b.size}cqw`, fontFamily: `"${font}", serif`, color, textAlign: b.align,
    fontWeight: b.bold ? 700 : 400, fontStyle: b.italic ? 'italic' : 'normal', textDecoration: b.u ? 'underline' : 'none',
    textTransform: b.caps ? 'uppercase' : 'none', letterSpacing: b.ls ? `${b.ls / 100}em` : 'normal', lineHeight: b.lh || 1.25,
    opacity: (b.op ?? 100) / 100, ...EFFECT[b.fx]?.(b.fxc, color),
  };
}

export function ShapeArt({ name, color, border = 0, borderColor }) {
  const s = shapeOf(name);
  const stroke = s.line ? color : border ? borderColor : 'none';
  const width = s.line ? border || LINE_WIDTH : border;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={s.d} fill={s.line ? 'none' : color} stroke={stroke} vectorEffect="non-scaling-stroke" style={{ strokeWidth: `${width}cqw` }} />
    </svg>
  );
}

export function BoxContent({ box: b, text, font, placeholder, photos, small }) {
  if (b.t === 'shape') {
    // A rounded square is drawn by CSS, so its corners stay round when stretched.
    const round = b.s === 'square' && b.rad;
    return (
      <div className="sk-ed-art" style={{ opacity: b.op / 100, transform: b.flip ? 'scaleX(-1)' : undefined }}>
        {round
          ? <div className="sk-ed-fill" style={{ background: b.color, borderRadius: `${(b.rad / 100) * Math.min(b.w, b.h)}cqw`, border: b.bw ? `${b.bw}cqw solid ${b.bc}` : undefined }} />
          : <ShapeArt name={b.s} color={b.color} border={b.bw} borderColor={b.bc} />}
      </div>
    );
  }
  if (b.t === 'image') {
    const photo = photos?.[b.asset];
    const style = { borderRadius: b.rad >= 50 ? '50%' : `${(b.rad / 100) * Math.min(b.w, b.h)}cqw`, border: b.bw ? `${b.bw}cqw solid ${b.bc || '#202020'}` : undefined };
    return (
      <div className="sk-ed-art" style={{ opacity: b.op / 100 }}>
        {photo ? <img src={photoUrl(photo.url, small ? 300 : 1600)} alt="" draggable="false" style={{ ...style, transform: b.flip ? 'scaleX(-1)' : undefined }} />
          : <div className="sk-ed-fill is-missing" style={style}>Photo</div>}
      </div>
    );
  }
  if (b.t === 'qr') return <div className="sk-ed-art"><QrArt url={b.url} /></div>;
  const shown = text || placeholder;
  return (
    <div className={'sk-ed-box-text' + (text ? '' : ' is-placeholder')} style={textStyle(b, font)}>
      {b.fx === 'highlight' ? <mark style={{ background: b.fxc || '#ffd60a' }}>{shown}</mark> : shown}
    </div>
  );
}

export const PageBackground = ({ page, images, small, onLoad }) => {
  const src = !page.bg && images[page.img];
  return src ? <img className="sk-ed-photo" src={src} alt="" draggable="false" loading={small ? 'lazy' : undefined} onLoad={onLoad} />
    : <div className="sk-ed-blank" style={{ background: page.bg || '#fff' }} />;
};

/** A finished page: no handles; empty wording is hidden unless `labelOf` is given. */
export const PrintPage = memo(function PrintPage({ doc, index, images, photos, fontOf, labelOf, aspect, small = true }) {
  return (
    <div className="sk-ed-page is-static" lang={doc.language} style={{ aspectRatio: String(aspect) }}>
      <PageBackground page={doc.pages[index]} images={images} small={small} />
      {doc.layout.filter((b) => pageOf(b) === index && (b.t || doc.fields[b.k] || labelOf)).map((b) => (
        <div key={b.k} className="sk-ed-box" data-check={b.k} style={boxStyle(b)}>
          <BoxContent box={b} text={doc.fields[b.k]} font={fontOf(b)} placeholder={labelOf?.(b.k)} photos={photos} small={small} />
        </div>
      ))}
    </div>
  );
});
