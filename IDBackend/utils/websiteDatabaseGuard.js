// Maintenance scripts in this repo write to the website's own database only.
// MIS Both is the live ERP and uses the same MONGO_URI variable name, so a
// script run with MIS environment variables could otherwise write website
// collections into the MIS database. Refuse any URI that does not explicitly
// name a website database.
export const WEBSITE_DATABASES=Object.freeze(['sanjusk','sanjusk_fresh']);

export function websiteDatabaseName(uri,MongoClient){
  if(!uri)throw Error('Explicit website database URI required.');
  const name=new MongoClient(uri).options.dbName;
  if(!WEBSITE_DATABASES.includes(name))
    throw Error(`Refusing to run: the URI must name one of ${WEBSITE_DATABASES.join(', ')}.`);
  return name;
}
