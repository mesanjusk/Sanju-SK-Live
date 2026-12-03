import Editor from '../../editor';

export default async function Page({ params, searchParams }) {
 const { token } = await params;
 const { type, format } = await searchParams;
 const initialFormat = ['wall', 'table'].includes(type) && ['3', '6'].includes(format) ? { type, format } : null;
 return <Editor key={token} token={token} initialFormat={initialFormat} />;
}
