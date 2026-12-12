exports.handler = async function(){
  var url = process.env.SUPABASE_URL;
  var publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  var headers = {
    "Content-Type":"application/json",
    "Cache-Control":"no-store"
  };

  if(!url || !publishableKey){
    return {
      statusCode:503,
      headers:headers,
      body:JSON.stringify({error:"Supabase environment variables are not configured."})
    };
  }

  return {
    statusCode:200,
    headers:headers,
    body:JSON.stringify({url:url,publishableKey:publishableKey})
  };
};
