import {useEffect,useMemo,useRef} from 'react';
import PinterestPinCard from './PinterestPinCard';
import PinterestVideoPin from './PinterestVideoPin';
import {interleavePinterestVideos, interleaveNativeDesigns} from './pinterestVideoFeed.mjs';
import {itemKey} from './endlessOrder.mjs';
import {uniqueDesigns} from './uniqueDesigns.mjs';

/**
 * Truly incremental Pinterest-style feed. Parent retrieves one MongoDB page
 * at a time; this component never fetches the complete catalog or repeats pins.
 */
export default function EndlessPinterestFeed({
  products=[],videos=[],nativeCards=[],includeStoreProducts=true,categoryById,whatsappNumber,hasMore=false,
  loadingMore=false,loadError=false,onLoadMore
}){
  const uniqueProducts=useMemo(()=>includeStoreProducts ? uniqueDesigns(products) : [],[products,includeStoreProducts]);
  const feedItems=useMemo(()=>interleaveNativeDesigns(interleavePinterestVideos(uniqueProducts,videos),nativeCards),[uniqueProducts,videos,nativeCards]);
  const sentinelRef=useRef(null);
  useEffect(()=>{
    if(!hasMore||loadingMore||loadError||!onLoadMore||!sentinelRef.current||
      typeof IntersectionObserver==='undefined')return undefined;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting&&
        !document.getElementById('sk-business-information')?.open)onLoadMore();
    },{rootMargin:'650px 0px',threshold:0});
    observer.observe(sentinelRef.current);
    return ()=>observer.disconnect();
  },[hasMore,loadingMore,loadError,onLoadMore,uniqueProducts.length]);

  return (
    <>
      <div className="sk-pin-masonry" aria-label="Browse custom printing and design ideas">
        {feedItems.map((item,index)=>item.kind==='video'?
          <PinterestVideoPin key={item.key} video={item.video}/>:
          item.kind==='native' ? <NativeDesignPin key={item.key} card={item.card} index={index}/> :
          <PinterestPinCard key={item.key} product={item.product} index={index}
            categoryName={categoryById.get(itemKey(item.product.category))?.name||item.product.category?.name||''}
            whatsappNumber={whatsappNumber}/>
        )}
      </div>
      {hasMore&&(
        <div ref={sentinelRef} className="sk-pin-feed-sentinel">
          {loadingMore?(
            <div className="sk-pin-loading-inline" role="status" aria-live="polite">
              <span className="sk-pin-spinner" aria-hidden="true"/>
              <span>Finding more ideas…</span>
            </div>
          ):loadError?(
            <button type="button" className="sk-pin-show-more" onClick={onLoadMore}>
              Could not load designs · Tap to retry
            </button>
          ):(
            <button type="button" className="sk-pin-show-more" onClick={onLoadMore}>
              Explore more designs <span aria-hidden="true">↓</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}

// The native editor routes are owned by Next rather than the React Router
// catch-all. A normal anchor keeps the existing public URLs and loads them.
export function NativeDesignPin({card,index}){
  return (
    <article className={'sk-pin-card sk-pin-shape-' + (index % 5)}>
      <div className="sk-pin-cover-wrap">
        <a href={card.href} className="sk-pin-cover" aria-label={'Open '+card.title}>
          {card.image ? <span className="sk-pin-image-frame is-loaded"><img src={card.image} alt={card.title} loading={index<3?'eager':'lazy'} decoding="async" width="480" height="600"/></span> :
            <span className="sk-pin-image-unavailable" role="img" aria-label={card.title}>{card.source==='calendar'?'Calendar':'Digital invitation'}</span>}
        </a>
      </div>
      <div className="sk-pin-under">
        <div className="sk-pin-card-text">
          <a href={card.href} className="sk-pin-card-title">{card.title}</a>
          <small>{card.subtitle}</small>
        </div>
        <a href={card.href} className="sk-pin-card-unit-price" aria-label={'View design '+card.title}>
          <strong className="sk-pin-ask-price">View</strong>
        </a>
      </div>
    </article>
  );
}
