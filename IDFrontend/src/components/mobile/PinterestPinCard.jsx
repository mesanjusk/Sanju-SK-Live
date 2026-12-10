import { memo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {productPath} from '../../utils/productUrl';
import { FaHeart, FaRegHeart, FaWhatsapp, FaRegImage } from 'react-icons/fa';
import { useFavorites } from '../../context/FavoritesContext';
import { listingPreviewCandidates } from '../../utils/media';
import {recordDesignInterest} from './interestRank.mjs';
import { trackWhatsAppClick,trackAnalyticsEvent } from '../../hooks/useAnalytics';
import { saveEnquiryLead } from '../../hooks/useWhatsApp';

function PinCover({ candidates, title, index, url, product, openPin, children }) {
  const [attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState(false);
  const src=candidates[attempt];
  return <div className={'sk-pin-cover-wrap'+(!src?' sk-pin-cover-wrap--text':'')}>
    <Link to={url} state={{ product }} onClick={openPin} className="sk-pin-cover" aria-label={'Open ' + title}>
      {src ? <span className={'sk-pin-image-frame'+(loaded?' is-loaded':'')}>
        {!loaded&&<span className="sk-pin-image-placeholder sk-pin-skeleton-cover" aria-hidden="true"/>}
        <img key={src} src={src} alt={title+' custom design by SANJU SK Digital, Gondia'} loading={index<3?'eager':'lazy'} decoding="async" width="480" height="600" onLoad={()=>setLoaded(true)} onError={()=>{setLoaded(false);setAttempt(i=>i+1)}}/>
      </span> : <span className="sk-pin-text-cover"><FaRegImage aria-hidden="true"/> <span>View details</span></span>}
    </Link>
    {children}
  </div>;
}

function PinterestPinCard({ product, index = 0, categoryName = '', whatsappNumber = '919372333633' }) {
  const { favorites, toggleFavorite } = useFavorites();
  const location = useLocation();
  const openPin = () => {
    if (location.pathname === '/') {
      try { sessionStorage.setItem('sk-home-scroll-position', String(Math.max(0, window.scrollY))); } catch {}
    }
    recordDesignInterest(product);
    trackAnalyticsEvent('product_click',{productId:id});
  };
  const id = String(product?._id || '');
  if (!id) return null;
  const candidates = listingPreviewCandidates(product);
  const isSaved = favorites.some(item => String(item._id) === id);
  // The smallest eligible tier is the advertised unit price for this design.
  const tiers = (Array.isArray(product.quantityPricing) ? product.quantityPricing : [])
    .filter(tier => Number(tier.price) > 0 && Number(tier.minQty) > 0)
    .sort((a,b)=>Number(a.minQty)-Number(b.minQty));
  const price = tiers.length ? Number(tiers[0].price)
    : Number(product.price) > 0 ? Number(product.price) : null;
  const priceQty = tiers[0] ? Number(tiers[0].minQty) : 1;
  const url = productPath(product);
  const message = 'Hi SANJU SK Digital, I would like a quote for ' + product.title +
    '. Design ID: ' + id + '. https://www.sanjusk.in' + url;
  const whatsapp = 'https://wa.me/' + String(whatsappNumber).replace(/\D/g, '') + '?text=' + encodeURIComponent(message);
  const enquire = () => {
    recordDesignInterest(product,'enquire');
    trackWhatsAppClick(id);
    saveEnquiryLead({productId:id,productName:product.title,message});
  };
  return (
    <article className={'sk-pin-card sk-pin-shape-' + (index % 5)}>
      <PinCover key={JSON.stringify(candidates)} candidates={candidates} title={product.title}
        index={index} url={url} product={product} openPin={openPin}>
        <a href={whatsapp} target="_blank" rel="noopener noreferrer"
          className="sk-pin-hover-quote" onClick={enquire}>
          <FaWhatsapp aria-hidden="true" /> Request quote
        </a>
        <button type="button" className={'sk-pin-save' + (isSaved ? ' is-saved' : '')}
          aria-label={isSaved ? 'Remove design from saved' : 'Save this design'}
          aria-pressed={isSaved} onClick={() => {recordDesignInterest(product,'save');trackAnalyticsEvent('favorite_save',{productId:id});toggleFavorite(product);}}>
          {isSaved ? <FaHeart/> : <FaRegHeart/>}
        </button>
      </PinCover>
      <div className="sk-pin-under">
        <div className="sk-pin-card-text">
          <Link to={url} state={{ product }} onClick={openPin} className="sk-pin-card-title">{product.title}</Link>
        </div>
        <Link to={url} state={{ product }} onClick={openPin}
          className="sk-pin-card-unit-price"
          aria-label={price !== null ? '₹' + price + ' per piece at ' + priceQty + ' pieces' : 'Ask price for ' + product.title}
          title={price !== null ? 'Per piece for ' + priceQty + '+ pcs' : 'Ask for price'}>
          {price !== null ? <><span aria-hidden="true">₹</span><strong>{price.toLocaleString('en-IN')}</strong></>
            : <strong className="sk-pin-ask-price">Quote</strong>}
        </Link>
      </div>
    </article>
  );
}
export default memo(PinterestPinCard);
