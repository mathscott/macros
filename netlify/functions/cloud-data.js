function jsonResponse(statusCode,body){
  return {
    statusCode:statusCode,
    headers:{
      "Content-Type":"application/json",
      "Cache-Control":"no-store"
    },
    body:JSON.stringify(body)
  };
}

function projectRefFromJwt(token){
  if(!token) return null;
  var parts=token.split(".");
  if(parts.length!==3) return null;
  try{
    var claims=JSON.parse(Buffer.from(parts[1].replace(/-/g,"+").replace(/_/g,"/"),"base64").toString("utf8"));
    return typeof claims.ref==="string"&&/^[a-z0-9-]+$/i.test(claims.ref)?claims.ref:null;
  }catch(error){
    return null;
  }
}

function supabaseApiUrl(){
  var databaseUrl;
  try{
    databaseUrl=new URL(process.env.SUPABASE_DATABASE_URL);
  }catch(error){
    throw new Error("SUPABASE_DATABASE_URL não contém uma URL válida.");
  }
  var directHost=databaseUrl.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
  var pooledUser=decodeURIComponent(databaseUrl.username).match(/^postgres\.([a-z0-9-]+)$/i);
  var projectRef=directHost
    ? directHost[1]
    : pooledUser
      ? pooledUser[1]
      : projectRefFromJwt(process.env.SUPABASE_ANON_KEY)||
        projectRefFromJwt(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if(!projectRef){
    throw new Error("Não foi possível identificar o projeto Supabase em SUPABASE_DATABASE_URL.");
  }
  return "https://"+projectRef+".supabase.co";
}

async function supabaseRequest(apiUrl,path,options){
  var headers={
    "apikey":process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Authorization":"Bearer "+process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Accept":"application/json"
  };
  Object.assign(headers,options&&options.headers||{});
  var response=await fetch(
    apiUrl+"/rest/v1/"+path,
    Object.assign({},options||{},{headers:headers})
  );
  var text=await response.text(),result;
  try{
    result=text?JSON.parse(text):null;
  }catch(error){
    throw new Error("Supabase retornou uma resposta inválida (HTTP "+response.status+").");
  }
  if(!response.ok){
    throw new Error(result&&result.message||"Erro do Supabase (HTTP "+response.status+").");
  }
  return result;
}

exports.handler=async function(event){
  if(!process.env.SUPABASE_DATABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY){
    return jsonResponse(503,{error:"Configure SUPABASE_DATABASE_URL e SUPABASE_SERVICE_ROLE_KEY no Netlify."});
  }
  var apiUrl;
  try{
    apiUrl=supabaseApiUrl();
  }catch(error){
    return jsonResponse(503,{error:error.message});
  }

  if(event.httpMethod==="GET"){
    try{
      var results=await Promise.all([
        supabaseRequest(apiUrl,"alimentos?select=*&order=nome.asc"),
        supabaseRequest(apiUrl,"dias?select=*&order=data.asc"),
        supabaseRequest(apiUrl,"refeicoes?select=*&order=ordem.asc"),
        supabaseRequest(apiUrl,"consumo?select=*"),
        supabaseRequest(apiUrl,"receitas?select=*&order=nome.asc"),
        supabaseRequest(apiUrl,"receita_ingredientes?select=*"),
        supabaseRequest(apiUrl,"app_config?select=refeicoes&id=eq.global")
      ]);
      return jsonResponse(200,{
        foods:results[0]||[],
        days:results[1]||[],
        meals:results[2]||[],
        consumption:results[3]||[],
        recipes:results[4]||[],
        recipeIngredients:results[5]||[],
        config:results[6]&&results[6][0]||null
      });
    }catch(error){
      console.error("Erro ao carregar dados do Supabase:",error);
      return jsonResponse(502,{error:error.message});
    }
  }

  if(event.httpMethod==="POST"){
    var payload;
    try{
      payload=JSON.parse(event.body||"");
    }catch(error){
      return jsonResponse(400,{error:"Envie um corpo JSON válido."});
    }
    if(!payload||!Array.isArray(payload.alimentos)||!Array.isArray(payload.dias)||
      !Array.isArray(payload.receitas)){
      return jsonResponse(400,{error:"O JSON precisa conter as listas alimentos, dias e receitas."});
    }
    try{
      await supabaseRequest(apiUrl,"rpc/save_app_state",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({p_payload:payload})
      });
      return jsonResponse(200,{saved:true});
    }catch(error){
      console.error("Erro ao salvar dados no Supabase:",error);
      return jsonResponse(502,{error:error.message});
    }
  }

  return jsonResponse(405,{error:"Método não permitido."});
};
