export async function readSyncJson(response){
 const text=await response.text();
 return text.trim()?JSON.parse(text):null;
}

