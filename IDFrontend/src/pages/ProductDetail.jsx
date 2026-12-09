import { ProductCreator, ProductDetailLayout, RelatedDesignJump, RelatedDesigns } from '../components/mobile/ProductDetailLayout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { FaArrowLeft, FaChevronLeft, FaChevronRight, FaHeart, FaRegHeart, FaRegThumbsUp, FaThumbsUp, FaShare, FaWhatsapp, FaYoutube, FaEllipsisH } from 'react-icons/fa';
import api from '../api';
import {productQuoteMessage} from './productQuote.mjs';
import SEO from '../components/SEO';
import DesignEditor from '../components/print/DesignEditor';
import { hasLivePrintEditor } from './livePrintEditor.mjs';
import { loadDesignDraft } from '../components/print/designDraft.mjs';
import {productPath,productAbsoluteUrl} from '../utils/productUrl';
import ProductStructuredData from '../components/ProductStructuredData';
import PinterestPinCard from '../components/mobile/PinterestPinCard';
import { uniqueDesigns } from '../components/mobile/uniqueDesigns.mjs';
import {recordDesignInterest,rankDesigns,getDesignInterests,freshFeedSeed,productId,categoryId} from '../components/mobile/interestRank.mjs';
import ProductStage from '../components/experience/ProductStage';
import useStableGalleryAspect from '../components/mobile/useStableGalleryAspect';
import { useFavorites } from '../context/FavoritesContext';
import { trackWhatsAppClick,trackAnalyticsEvent } from '../hooks/useAnalytics';
import { saveEnquiryLead, resolveCategoryName } from '../hooks/useWhatsApp';
import '../components/mobile/pinterest-storefront.css';
import '../styles/product-gallery-fixed.css';

const idOf = value => String(value?._id || value?.category_uuid || value || '');
const getPriceForQty = (product, qty) => {
  const tiers = Array.isArray(product?.quantityPricing) ? product.quantityPricing : [];
  const matched = tiers.filter(t => qty >= Number(t.minQty) &&
    (!t.maxQty || qty <= Number(t.maxQty))).sort((a,b) => Number(b.minQty) - Number(a.minQty))[0];
  if (matched && Number(matched.price) > 0) return Number(matched.price);
  if (tiers.length) return null; // Never price an unmatched quantity at a different tier.
  return Number(product?.price) > 0 ? Number(product.price) : null;
};
const getYouTubeId = url => {
  const match = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/))([\w-]{11})/);
  return match ? match[1] : null;
};

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const initial = (String(location.state?.product?.slug || '') === String(id) || idOf(location.state?.product) === String(id)) ? location.state.product : null;
  const [product, setProduct] = useState(initial);
  const [loading, setLoading] = useState(!initial);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [imgIdx, setImgIdx] = useState(0);
  const [categoryName, setCategoryName] = useState('');
  const [related, setRelated] = useState([]);
  const [relatedSeed] = useState(freshFeedSeed);
  const [zoomOpen,setZoomOpen] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [design, setDesign] = useState(null);
  const liveEditorSection = useRef(null);
  const [optionResult, setOptionResult] = useState(null);
  const [quoteSelection, setQuoteSelection] = useState(null);
  const listingId = product?._id;
  const currentDesign = design?.listingId === listingId ? design : null;

  useEffect(() => {
    setOptionResult(null);
    setQuoteSelection(null);
    if (!listingId) return;
    const controller = new AbortController();
    api.get('/api/listings/' + encodeURIComponent(listingId) + '/options', {
      signal: controller.signal, timeout: 5000,
    }).then(({data}) => {
      if (!controller.signal.aborted && Array.isArray(data.options)) {
        setOptionResult({listingId,options:data.options});
      }
    }).catch(() => { /* The standard product and quotation still work. */ });
    return () => controller.abort();
  }, [listingId, reloadKey]);

  useEffect(() => {
    if (!listingId) return;
    const controller = new AbortController();
    api.get('/api/print-templates/' + encodeURIComponent(listingId), {
      signal: controller.signal, timeout: 18000,
    }).then(({ data }) => {
      if (!controller.signal.aborted && hasLivePrintEditor(data.template)) {
        setDesign({ listingId, template: data.template, values: loadDesignDraft(listingId, data.template) });
      }
    }).catch(() => { /* Checkout can retry template retrieval before submitting. */ });
    return () => controller.abort();
  }, [listingId]);
  const images=useMemo(()=>Array.isArray(product?.images)
    ? product.images.filter(src=>typeof src==='string'&&src.trim())
    : [product?.images||product?.imageUrl].filter(src=>typeof src==='string'&&src.trim()),
    [product?.images,product?.imageUrl]);
  // Measure *all* photos once; selected images never change the container height.
  const galleryHeightRatio=useStableGalleryAspect(images,id);
  const { favorites, liked, toggleFavorite, toggleLiked } = useFavorites();
  useEffect(()=>{
    if(id)trackAnalyticsEvent('product_view',{productId:String(id)});
  },[id]);
  useEffect(()=>{
    if (!zoomOpen) return undefined;
    const onEscape = event => { if(event.key === 'Escape') setZoomOpen(false); };
    document.addEventListener('keydown',onEscape);
    return () => document.removeEventListener('keydown',onEscape);
  },[zoomOpen]);

  useEffect(() => {
    let active = true;
    const preview = (String(location.state?.product?.slug || '') === String(id) || idOf(location.state?.product) === String(id)) ? location.state.product : null;
    setProduct(preview);
    if(preview)recordDesignInterest(preview);
    setLoading(!preview);
    setLoadError(false);
    setImgIdx(0);
    setRelated([]);
    window.scrollTo({top:0,behavior:'auto'});
    const fetchProduct = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await api.get('/api/listings/' + id, {timeout:18000});
          if (!active) return;
          if (!response.data?._id) throw new Error('Incomplete product details');
          setProduct(response.data);
          recordDesignInterest(response.data);
          setLoading(false);
          setLoadError(false);
          return;
        } catch (error) {
          if (!active) return;
          if (error?.response?.status === 404) break;
          if (attempt < 2) await new Promise(resolve=>setTimeout(resolve,1200*(attempt+1)));
        }
      }
      if (active) { setLoading(false);setLoadError(!preview); }
    };
    fetchProduct();
    return () => {active=false;};
  }, [id, reloadKey]);

  const productCategory = idOf(product?.category);
  useEffect(() => {
    if (!productCategory) return undefined;
    let active = true;
    const controller = new AbortController();
    resolveCategoryName(product?.category).then(name=>{if(active)setCategoryName(name||'');}).catch(()=>{});
    api.get('/api/listings',{timeout:14000})
      .then(async response=>{
        if (!active) return;
        const products = Array.isArray(response.data) ? response.data : response.data?.result;
        if (!Array.isArray(products)) return;
        const candidates=uniqueDesigns(products.filter(item=>String(item?._id)!==String(id)));
        const interests=getDesignInterests();
        setRelated(rankDesigns(candidates,{seed:relatedSeed,interests}).slice(0,24));
        if(!interests.length||candidates.length<2)return;
        try {
          const sample=rankDesigns(candidates,{seed:relatedSeed,interests}).slice(0,48);
          const ai=await fetch('/api/recommendations',{
            method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
            body:JSON.stringify({interests:interests.slice(0,4),
              candidates:sample.map(p=>({id:productId(p),
                title:String(p.title||'').slice(0,130),
                category:String(p.category?.name||categoryId(p)),
                description:String(p.description||'').slice(0,120)}))})
          });
          if(!ai.ok)return;
          const result=await ai.json();
          if(active&&!controller.signal.aborted&&result.mode==='gemini'&&Array.isArray(result.ids)){
            setRelated(rankDesigns(candidates,{seed:relatedSeed,interests,aiIds:result.ids}).slice(0,24));
          }
        } catch { /* Local related-design ranking is the fallback. */ }
      }).catch(()=>{});
    return () => {active=false;controller.abort();};
  }, [productCategory, id, relatedSeed]);

  if (loading && !product) return (
    <div className="sk-pinterest-home sk-pin-detail-page sk-public-site">
      <div className="sk-pin-detail-head"><button type="button" className="sk-pin-round-action"
        onClick={()=>navigate(-1)} aria-label="Go back"><FaArrowLeft/></button></div>
      <div className="sk-pin-detail-loading" role="status">Opening your design…</div>
    </div>
  );
  if (!product) return (
    <div className="sk-pinterest-home sk-pin-detail-page sk-public-site">
      <div className="sk-pin-detail-head"><button type="button" className="sk-pin-round-action"
        onClick={()=>navigate('/')} aria-label="Back to gallery"><FaArrowLeft/></button></div>
      <div className="sk-pin-detail-error">
        <h1>{loadError ? 'This design is temporarily unavailable' : 'Design not found'}</h1>
        <p>{loadError ? 'Our catalog is still loading. You can retry without losing your place.' :
          'Browse the current gallery to find another design.'}</p>
        <button type="button" onClick={()=>setReloadKey(x=>x+1)}>Try again</button>
        <Link to="/">Explore designs</Link>
      </div>
    </div>
  );

  const legacyProductRoute=location.pathname.startsWith('/product-view/');
  const activeIndex = Math.min(imgIdx,Math.max(0,images.length-1));
  const image = images[activeIndex] || null;
  const isSaved = favorites.some(item=>String(item._id)===String(product._id));
  const isLiked = liked.some(item=>String(item._id)===String(product._id));
  const tiers = Array.isArray(product.quantityPricing) ? product.quantityPricing : [];
  const firstTier = [...tiers].sort((a,b)=>Number(a.minQty)-Number(b.minQty))[0];
  const initialQuantity = Math.max(1, Number(firstTier?.minQty)||1);
  const price = getPriceForQty(product,initialQuantity);
  const ytId = getYouTubeId(product.youtubeUrl);
  const quoteOptions=optionResult?.listingId===listingId?(optionResult?.options??[]):[];
  const selectedOption=quoteSelection?.listingId===listingId
    ? quoteOptions.find(option=>option.code===quoteSelection?.code):null;
  const quoteInput={title:product.title,id:product._id,price,image,url:productAbsoluteUrl(product)};
  const message=productQuoteMessage(quoteInput);
  const optionMessage=selectedOption?productQuoteMessage({...quoteInput,variant:selectedOption}):null;
  const whatsAppLink=text=>'https://wa.me/919372333633?text='+encodeURIComponent(text);
  const waHref=whatsAppLink(message);
  const enquire=(text=message) => {
    trackWhatsAppClick(product._id);
    saveEnquiryLead({productId:product._id,productName:product.title,message:text});
  };
  const openLiveEditor = () => {
    const target=liveEditorSection.current;
    if(!target)return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  };
  const buyNow = () => {
    recordDesignInterest(product, 'enquire');
    navigate('/checkout?product=' + encodeURIComponent(product._id),
      { state: {
        product,
        designDraft: currentDesign && { version: currentDesign.template.version, values: currentDesign.values },
      } });
  };
  const share = () => {
    const url = productAbsoluteUrl(product);
    if (navigator.share) navigator.share({title:product.title,url}).catch(()=>{});
    else navigator.clipboard?.writeText(url)?.catch(()=>{});
  };
  const back = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };
  return (
    <>
      <SEO title={product.seoTitle || product.title}
        description={product.seoDescription || product.description || product.title}
        image={images[0]} pathname={productPath(product)}
        noIndex={product.searchIndexable===false||legacyProductRoute}
        followWhenNoIndex={product.searchIndexable===false&&!legacyProductRoute} />
      <ProductStructuredData product={product} categoryName={categoryName} />
      <ProductDetailLayout
        onBack={back}
        actions={
          <>
            <button type="button" className="sk-pin-round-action" aria-label="Share this design"
              onClick={share}><FaShare/></button>
            <button type="button" className={'sk-pin-round-action' + (isLiked?' sk-pin-detail-fav':'')}
              aria-pressed={isLiked} aria-label={isLiked?'Unlike this design':'Like this design'}
              onClick={()=>{recordDesignInterest(product,'like');toggleLiked(product);}}>
              {isLiked?<FaThumbsUp/>:<FaRegThumbsUp/>}
            </button>
            <button type="button" className={'sk-pin-round-action' + (isSaved?' sk-pin-detail-fav':'')}
              aria-pressed={isSaved} aria-label={isSaved?'Remove from saved':'Save this design'}
              onClick={()=>toggleFavorite(product)}>
              {isSaved?<FaHeart/>:<FaRegHeart/>}
            </button>
          </>
        }
        visual={
          <>
            <div className="sk-pin-detail-visual" style={{
              '--sk-product-gallery-aspect':'1 / '+galleryHeightRatio
            }}>
              {image ? <button type="button" className="sk-pin-detail-image-button"
                aria-label="View full size image" onClick={()=>setZoomOpen(true)}>
                <img src={image} alt={product.title+' custom design'} className="sk-pin-detail-image"
                fetchPriority="high" decoding="async" /></button> :
                <div className="sk-pin-no-image">✦</div>}
              {related.length > 0 && <RelatedDesignJump />}
              {images.length>1 && <div className="sk-pin-detail-visual-nav">
                <button type="button" aria-label="Previous photo"
                  onClick={()=>setImgIdx((activeIndex-1+images.length)%images.length)}>
                  <FaChevronLeft/>
                </button>
                <button type="button" aria-label="Next photo"
                  onClick={()=>setImgIdx((activeIndex+1)%images.length)}>
                  <FaChevronRight/>
                </button>
              </div>}
            </div>
            {images.length>1 && (
              <nav className="sk-pin-detail-thumbs" aria-label="Product photos">
                {images.map((src,i)=><button key={src+i} type="button" onClick={()=>setImgIdx(i)}
                  className={i===activeIndex?'is-current':''}
                  aria-label={'Show photo '+(i+1)} aria-current={i===activeIndex?'true':undefined}>
                  <img src={src} loading="lazy" alt="" />
                </button>)}
              </nav>
            )}
          </>
        }
        info={
          <>
            <div className="sk-pin-commerce-actions" aria-label="Design actions">
              <button type="button" className={'sk-pin-commerce-icon'+(isLiked?' is-liked':'')}
                aria-label={isLiked?'Unlike design':'Like design'} aria-pressed={isLiked}
                onClick={()=>{recordDesignInterest(product,'like');toggleLiked(product);}}>
                {isLiked?<FaHeart/>:<FaRegHeart/>}
              </button>
              <button type="button" className="sk-pin-commerce-icon"
                aria-label="Share design" onClick={share}><FaShare/></button>
              <details className="sk-pin-commerce-menu">
                <summary aria-label="More design actions"><FaEllipsisH/></summary>
                <div className="sk-pin-commerce-menu-panel">
                  <button type="button" onClick={()=>toggleFavorite(product)}>
                    {isSaved?'Remove from saved':'Save this design'}
                  </button>
                  <a href={waHref} target="_blank" rel="noopener noreferrer"
                    onClick={()=>enquire()}>Request a custom quote</a>
                </div>
              </details>
              {currentDesign
                ? <button type="button" className="sk-pin-buy-primary" aria-controls="sk-live-print-editor" onClick={openLiveEditor}>Live edit</button>
                : <button type="button" className="sk-pin-buy-primary" onClick={buyNow}>Order or request a quote</button>}
            </div>
            <ProductCreator category={categoryName || 'Custom made to order'} />
            <h1>{product.title}</h1>
            {quoteOptions.length>0&&<section aria-label="Product options for a quote" className="my-4 space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm">
              <label className="block font-semibold">Options for a custom quote
                <select className="mt-1 block w-full rounded-lg border border-violet-200 bg-white p-2" value={selectedOption?.code??''}
                  onChange={event=>setQuoteSelection({listingId,code:event.target.value})}>
                  <option value="">Choose an option</option>
                  {quoteOptions.map(option=><option key={option.code} value={option.code}>
                    {[option.name,option.size,option.material].filter(Boolean).join(' · ')}
                  </option>)}
                </select>
              </label>
              <p>Ask us to confirm the price and availability. Online ordering still uses the standard product.</p>
              {optionMessage&&<a href={whatsAppLink(optionMessage)} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-3 py-2 font-semibold text-white"
                onClick={()=>enquire(optionMessage)}><FaWhatsapp aria-hidden="true"/> Quote this option on WhatsApp</a>}
            </section>}
            {ytId && <button type="button" className="sk-pin-detail-video-btn"
              onClick={()=>setShowVideo(true)}><FaYoutube/> Watch design video</button>}
            {(product.model3dUrl||product.modelUrl||product.glbUrl) && (
              <details className="sk-pin-detail-model">
                <summary>View this design in 3D</summary>
                <ProductStage images={images} title={product.title} activeIndex={activeIndex}
                  onIndexChange={setImgIdx} modelUrl={product.model3dUrl||product.modelUrl||product.glbUrl} />
              </details>
            )}
          </>
        }
      >
        {currentDesign && (
          <section id="sk-live-print-editor" ref={liveEditorSection} tabIndex={-1}
            aria-label="Live print design editor" className="sk-pin-detail-related scroll-mt-24">
            <DesignEditor
              key={currentDesign.template.version}
              productId={listingId}
              template={currentDesign.template}
              values={currentDesign.values}
              onChange={values => setDesign(previous => ({ ...previous, values }))}
            />
            <button type="button" className="sk-pin-buy-primary" onClick={buyNow}>Continue to order details</button>
          </section>
        )}
        {related.length > 0 && <RelatedDesigns>
          {related.map((item, index) => <PinterestPinCard key={item._id} product={item}
            index={index} categoryName={categoryName} />)}
        </RelatedDesigns>}
        {zoomOpen&&image&&<div role="dialog" aria-modal="true" aria-label="Full size design photo"
          className="sk-pin-zoom-modal" onClick={()=>setZoomOpen(false)}>
          <button type="button" className="sk-pin-zoom-close" onClick={()=>setZoomOpen(false)}
            aria-label="Close full size image">×</button>
          <img src={image} alt={product.title+' full size design'} onClick={event=>event.stopPropagation()}/>
        </div>}
        {showVideo&&ytId&& <div role="dialog" aria-modal="true" aria-label="Design video"
          className="sk-pin-detail-modal" onClick={()=>setShowVideo(false)}>
          <div onClick={event=>event.stopPropagation()}>
            <button type="button" onClick={()=>setShowVideo(false)}>Close video</button>
            <iframe title="Product video" src={'https://www.youtube-nocookie.com/embed/'+ytId+'?autoplay=1'}
              allow="autoplay;encrypted-media" allowFullScreen/>
          </div>
        </div>}

      </ProductDetailLayout>
    </>
  );
}
