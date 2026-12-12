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

async function supabaseRequest(path,options){
  var headers={
    "apikey":process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Authorization":"Bearer "+process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Accept":"application/json"
  };
  Object.assign(headers,options&&options.headers||{});
  var response=await fetch(
    process.env.SUPABASE_URL.replace(/\/+$/,"")+"/rest/v1/"+path,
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
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY){
    return jsonResponse(503,{error:"Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no Netlify."});
  }

  if(event.httpMethod==="GET"){
    try{
      var results=await Promise.all([
        supabaseRequest("alimentos?select=*&order=nome.asc"),
        supabaseRequest("dias?select=*&order=data.asc"),
        supabaseRequest("refeicoes?select=*&order=ordem.asc"),
        supabaseRequest("consumo?select=*")
      ]);
      return jsonResponse(200,{
        foods:results[0]||[],
        days:results[1]||[],
        meals:results[2]||[],
        consumption:results[3]||[]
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
    if(!payload||!Array.isArray(payload.alimentos)||!Array.isArray(payload.dias)){
      return jsonResponse(400,{error:"O JSON precisa conter as listas alimentos e dias."});
    }
    try{
      await supabaseRequest("rpc/save_app_state",{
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
