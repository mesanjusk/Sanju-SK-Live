import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation,useNavigate,useSearchParams} from 'react-router-dom';
import {FaArrowLeft,FaWhatsapp,FaCheckCircle} from 'react-icons/fa';
import api from '../api';
import {trackAnalyticsEvent} from '../hooks/useAnalytics';
import SEO from '../components/SEO';
import DesignEditor from '../components/print/DesignEditor.jsx';
import DesignPreview from '../components/print/DesignPreview';
import {hasLivePrintEditor} from './livePrintEditor.mjs';
import { clearDesignDraft, loadDesignDraft, loadDesignStyles } from '../components/print/designDraft.mjs';
import { getBrowserQuoteAttempt, orderQuoteWhatsApp } from '../components/print/quoteHandoff.mjs';
import '../styles/pinterest-responsive-2026.css';

export function sortedQuantityTiers(product){
  return (Array.isArray(product?.quantityPricing)?product.quantityPricing:[])
    .filter(t=>Number(t.minQty)>0&&Number(t.price)>0)
    .sort((a,b)=>Number(a.minQty)-Number(b.minQty));
}
export function initialOrderQuantity(product){
  return Math.max(1,Math.min(100000,Number(sortedQuantityTiers(product)[0]?.minQty)||1));
}
export function findUnitPrice(product,quantity){
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)return null;
  const tiers=Array.isArray(product?.quantityPricing)?product.quantityPricing:[];
  if(tiers.length){
    const match=tiers.filter(t=>quantity>=Number(t.minQty)&&
      (!t.maxQty||quantity<=Number(t.maxQty)))
      .sort((a,b)=>Number(b.minQty)-Number(a.minQty))[0];
    return match&&Number(match.price)>0?Number(match.price):null;
  }
  return Number(product?.price)>0?Number(product.price):null;
}
const rupees=paise=>'₹'+(Number(paise||0)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const trackUrl=(ref,token)=>'/track-order#'+ref+'.'+token;

export default function Checkout(){
  const [params] = useSearchParams();
  const productId = params.get('product') || '';
  return <ProductCheckout key={productId} productId={productId} queryQuantity={params.get('qty')} />;
}

function ProductCheckout({ productId, queryQuantity }) {
  const location=useLocation(),navigate=useNavigate();
  const initial=String(location.state?.product?._id||'')===productId?location.state.product:null;
  const q=Number(queryQuantity||location.state?.quantity);
  const hasQueryQty=Number.isSafeInteger(q)&&q>=1&&q<=100000;
  const [product,setProduct]=useState(initial);
  const [loading,setLoading]=useState(!initial);
  const [qty,setQty]=useState(()=>String(hasQueryQty?q:initialOrderQuantity(initial)));
  const [quantityTouched,setQuantityTouched]=useState(hasQueryQty);
  const [estimate,setEstimate]=useState(null);
  const [estimateLoading,setEstimateLoading]=useState(false);
  const [form,setForm]=useState({name:'',phone:'',address:'',instructions:''});
  const [template,setTemplate]=useState(null),[values,setValues]=useState({}),[templateState,setTemplateState]=useState('loading');
  const [styles,setStyles]=useState({});
  useEffect(() => {
    const controller = new AbortController();
    api.get('/api/print-templates/' + encodeURIComponent(productId), {
      signal: controller.signal, timeout: 18000,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      if(data.template&&!hasLivePrintEditor(data.template)){
        setTemplate(null);setTemplateState('error');return;
      }
      setTemplate(data.template);
      if(data.template){
        setValues(loadDesignDraft(productId,data.template,location.state?.designDraft));
        setStyles(loadDesignStyles(productId,data.template,location.state?.designDraft));
      }else setStyles({});
      setTemplateState('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setTemplateState('error');
    });
    return () => controller.abort();
  }, [productId, location.state?.designDraft]);
  const [imageIndex,setImageIndex]=useState(0),[customerOpen,setCustomerOpen]=useState(false);
  const [custom,setCustom]=useState({size:'',material:'',deadline:'',artworkNotes:''});
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[completion,setCompletion]=useState(null);
  const currentAttempt=useRef(null),saving=useRef(false);
  useEffect(()=>{
    if(productId)trackAnalyticsEvent('checkout_start',{productId});
  },[productId]);

  useEffect(()=>{
    let active=true;
    setLoading(!initial);setError('');
    Promise.allSettled([api.get('/api/listings/'+encodeURIComponent(productId),{timeout:18000})]).then(([listing])=>{
      if(!active)return;
      if(listing.status==='fulfilled'&&String(listing.value.data?._id||'')===productId)
        setProduct(listing.value.data);
      else if(!initial){setProduct(null);setError('This design is temporarily unavailable.');}
    }).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[productId]);
  useEffect(()=>{
    if(product&&!quantityTouched)setQty(String(initialOrderQuantity(product)));
  },[product,quantityTouched]);

  const quantity=Number(qty);
  const validQuantity=Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=100000;
  const tiers=useMemo(()=>sortedQuantityTiers(product),[product]);
  const unitPrice=useMemo(()=>validQuantity?findUnitPrice(product,quantity):null,
    [product,quantity,validQuantity]);
  const estimatedBasePaise=unitPrice!==null?Math.round(unitPrice*quantity*100):null;
  useEffect(()=>{
    setEstimate(null);
    if(!product||!validQuantity)return undefined;
    let active=true;
    const controller=new AbortController();
    const timeout=window.setTimeout(async()=>{
      setEstimateLoading(true);
      try{
        const r=await api.get('/api/orders/estimate',{
          params:{productId,quantity},signal:controller.signal,timeout:12000
        });
        if(active&&r.data?.quantity===quantity)setEstimate(r.data);
      }catch{/* Older backend means quote-only; never guess tax/delivery for UPI. */}
      finally{if(active)setEstimateLoading(false);}
    },280);
    return()=>{active=false;controller.abort();window.clearTimeout(timeout);};
  },[productId,quantity,validQuantity,product]);

  const accurateTotal=estimate&&!estimate.needsQuote&&estimate.quantity===quantity&&
    Number.isSafeInteger(estimate.totalPaise)?estimate.totalPaise:null;
  const selectQuantity=value=>{setQuantityTouched(true);setQty(String(Math.max(1,Math.min(100000,Number(value)||1))));};
  const buyer={...form,name:form.name.trim(),phone:form.phone.trim(),address:form.address.trim()};
  const customization={...custom,artworkNotes:[custom.artworkNotes,form.instructions].filter(Boolean).join(' · ').slice(0,500)};

  function openCustomer(){
    const missing=template?.pages.flatMap(page=>page.fields).find(field=>field.required&&!String(values[field.id]??field.defaultValue??'').trim());
    if(missing){setError('Please complete '+missing.label+' using the editing buttons.');return;}
    setError('');setCustomerOpen(true);
    window.requestAnimationFrame(()=>document.getElementById('sk-personalise-customer')?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  async function saveEnquiry(){
    if(!product||!validQuantity)throw Error('Select a valid design and quantity.');
    const missing=template?.pages.flatMap(page=>page.fields).find(field=>field.required&&!String(values[field.id]??field.defaultValue??'').trim());
    if(missing)throw Error('Please complete '+missing.label+' using the editing buttons.');
    const input={productId,quantity,customer:buyer,customization,
      ...(template?{personalisation:{version:template.version,values,styles}}:{})};
    const scoped=template&&api.defaults.baseURL==='/_sk-store';
    let attempt;
    if(scoped){
      attempt=getBrowserQuoteAttempt(currentAttempt.current,input);
      currentAttempt.current=attempt;
      if(!attempt.scope&&!attempt.legacy){
        try{
          const {data}=await api.post('/api/orders/enquiries/browser-session',{}, {timeout:10000});
          if(typeof data?.scope!=='string'||!/^[a-f0-9]{64}$/.test(data.scope))
            throw Error('Unable to start a private browser quote.');
          attempt.scope=data.scope;
        }catch(e){
          // The handshake has no order side effect. Only its explicit
          // negative capability may select the legacy first submission.
          if(e.response?.data?.browserQuoteAvailable!==false)throw e;
          attempt.legacy=true;
        }
      }
    }
    let r;
    try{
      r=await api.post('/api/orders/enquiries',{
        ...input,...(attempt?.scope?{browserQuote:{scope:attempt.scope,requestId:attempt.requestId}}:{})
      },{timeout:25000});
    }catch(e){
      if(attempt&&(!e.response||e.response.status>=500)){
        attempt.uncertain=true;
        if(attempt.legacy)throw Error('Quote confirmation was interrupted. Please ask the studio to check before submitting again.');
      }
      throw e;
    }
    if(!r.data?.orderRef||!r.data?.trackingToken){
      if(attempt)attempt.uncertain=true;
      throw Error(attempt?.legacy?
        'Quote confirmation was interrupted. Please ask the studio to check before submitting again.':
        'Quote confirmation was interrupted. Retry without changing your details.');
    }
    if(template)clearDesignDraft(productId,template,values,styles);
    trackAnalyticsEvent('quote_request',{productId});
    setCompletion({ref:r.data.orderRef,token:r.data.trackingToken,productId,quantity});
    currentAttempt.current=null;
  }
  async function submit(event){
    event.preventDefault();
    if(saving.current)return;
    saving.current=true;setBusy(true);setError('');
    try{await saveEnquiry();}
    catch(e){setError(e.response?.data?.message||e.message||'Could not save your order. Please retry.');}
    finally{saving.current=false;setBusy(false);}
  }
  if(completion)return <main className="sk-commerce-checkout sk-commerce-checkout-compact">
    <SEO title="Order request received" pathname="/checkout" noIndex/>
    <section className="sk-checkout-panel sk-checkout-success">
      <FaCheckCircle aria-hidden="true"/>
      <h1>Order request saved</h1>
      <p>Continue to WhatsApp and send your order reference to the studio. Pricing, artwork and payment will be confirmed there.</p>
      <p>Order reference: <strong>{completion.ref}</strong></p>
      <p>Keep this private tracking link — anyone who has it can check your order, edit the design while it is being prepared, and approve artwork.</p>
      <a className="sk-checkout-whatsapp" href={orderQuoteWhatsApp({
        reference:completion.ref,productId:completion.productId,quantity:completion.quantity,
      })} target="_blank" rel="noopener noreferrer"><FaWhatsapp/> Send order on WhatsApp</a>
      <Link to={trackUrl(completion.ref,completion.token)}>Track order & edit design</Link>
      <Link to="/">More designs</Link>
    </section>
  </main>;
  const images=Array.isArray(product?.images)?product.images.filter(Boolean):[];
  const activeImage=Math.min(imageIndex,Math.max(0,images.length-1));
  const canOrder=!busy&&!loading&&!!product&&validQuantity&&!estimateLoading&&templateState==='ready';
  return <main className="sk-commerce-checkout sk-commerce-checkout-compact sk-personalise-checkout">
    <SEO title="Personalise & order" pathname="/checkout" noIndex/>
    <header className="sk-checkout-header">
      <button type="button" aria-label={customerOpen?'Back to editing':'Back to item details'}
        onClick={()=>customerOpen?setCustomerOpen(false):navigate(productId?'/products/'+encodeURIComponent(productId):'/')}><FaArrowLeft/></button>
      <div><small>{customerOpen?'REVIEW YOUR REQUEST':'SK DIGITAL'}</small><h1>{product?.title||'Personalise your design'}</h1></div>
    </header>
    {!customerOpen&&<div className="sk-personalise-stage">
      {(loading||templateState==='loading')?<div className="sk-personalise-skeleton" role="status" aria-label="Loading design"/>:
        template?<DesignEditor key={template.version} productId={productId} template={template} values={values} onChange={setValues}
          styles={styles} onStylesChange={setStyles} inCheckout disabled={busy}/>:
        <>{images.length>0&&<img className="sk-personalise-artwork" src={images[activeImage]} alt={product?.title||'Product artwork'}/>}
          {images.length>1&&<><div className="sk-personalise-nav">
            <button type="button" aria-label="Previous artwork" onClick={()=>setImageIndex((activeImage+images.length-1)%images.length)}>‹</button>
            <select aria-label="Artwork" value={activeImage} onChange={e=>setImageIndex(Number(e.target.value))}>{images.map((_,i)=><option key={i} value={i}>Design {i+1}</option>)}</select>
            <button type="button" aria-label="Next artwork" onClick={()=>setImageIndex((activeImage+1)%images.length)}>›</button>
          </div><div className="sk-personalise-dots">{images.map((_,i)=><button type="button" key={i} aria-label={'Design '+(i+1)} aria-pressed={i===activeImage} onClick={()=>setImageIndex(i)}/>)}</div></>}
        </>}
      {templateState==='error'&&<p role="alert">Could not load personalisation settings. Reload before ordering.</p>}
      {!loading&&!product&&<p role="status">Design unavailable</p>}
      {error&&<p className="sk-checkout-error" role="alert">{error}</p>}
    </div>}
    {customerOpen&&<section id="sk-personalise-customer" className="sk-checkout-panel sk-checkout-customer sk-personalise-customer">
        <h2>Review your artwork and order details</h2>
        {template&&<DesignPreview template={template} values={values} styles={styles}/>}
        <p>Review the editable wording and styling before saving. The print layout remains unchanged.</p>
        <button type="button" onClick={()=>setCustomerOpen(false)} disabled={busy}>
          {template?'Back to live edit':'Back to design'}
        </button>
        {error&&<p className="sk-checkout-error" role="alert">{error}</p>}
        <form id="sk-personalise-order-form" onSubmit={submit}>
          <label>Size preference (does not change the layout)<input maxLength="80" value={custom.size}
            onChange={e=>setCustom({...custom,size:e.target.value})}/></label>
          <label>Material preference<input maxLength="80" value={custom.material}
            onChange={e=>setCustom({...custom,material:e.target.value})}/></label>
          <label>Required by<input type="date" value={custom.deadline}
            onChange={e=>setCustom({...custom,deadline:e.target.value})}/></label>
          <label>Notes for the studio<textarea rows="2" maxLength="500"
            value={custom.artworkNotes} onChange={e=>setCustom({...custom,artworkNotes:e.target.value})}/></label>
          <label>Full name<input required maxLength="80" minLength="2" autoComplete="name"
            placeholder="Your name" value={form.name}
            onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Mobile number<input required type="tel" inputMode="numeric"
            pattern="[6-9][0-9]{9}" maxLength="10" autoComplete="tel-national"
            placeholder="10-digit mobile number" value={form.phone}
            onChange={e=>setForm({...form,phone:e.target.value.replace(/[^0-9]/g,'')})}/></label>
          <label>Delivery address (optional)<textarea rows="2" maxLength="500" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>


        </form>

        <p className="sk-checkout-note">
          Payment is arranged with the studio on WhatsApp after the final quotation.
          {' '}Custom print production starts after artwork approval.
        </p>
        <Link className="sk-order-policy-link" to="/order-information">
          Ordering, delivery and cancellation information
        </Link>
      </section>}
    <div className="sk-personalise-orderbar">
      <div className="sk-personalise-orderbar-inner">
        <label className="sk-personalise-quantity">Quantity
          {tiers.length>0?<select aria-label="Quantity" value={tiers.some(t=>Number(t.minQty)===quantity)?qty:'custom'} onChange={e=>e.target.value==='custom'?(setQuantityTouched(true),setQty('')):selectQuantity(e.target.value)}>
            {tiers.map((tier,i)=><option key={i} value={tier.minQty}>{tier.minQty} pcs</option>)}<option value="custom">Custom</option>
          </select>:null}
          {(!tiers.length||!tiers.some(t=>Number(t.minQty)===quantity))&&<input aria-label="Custom quantity" type="number" min="1" max="100000" step="1" inputMode="numeric" value={qty} onChange={e=>{setQuantityTouched(true);setQty(e.target.value);}}/>}
        </label>
        <div className="sk-personalise-total" aria-live="polite"><span>Total</span><strong>{accurateTotal!==null?rupees(accurateTotal):estimatedBasePaise!==null?rupees(estimatedBasePaise):'Quote'}</strong>{accurateTotal===null&&estimatedBasePaise!==null&&<small>Before tax/delivery</small>}</div>
        {customerOpen?<button className="sk-checkout-pay" form="sk-personalise-order-form" type="submit" disabled={!canOrder}>{busy?'Saving…':'Save quote request'}</button>:<button className="sk-checkout-pay" type="button" disabled={!canOrder} onClick={openCustomer}>Review order</button>}
      </div>
    </div>
  </main>;
}
