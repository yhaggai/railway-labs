import {useEffect, useState} from 'react';
import type {Time, Weather} from './atmosphere.ts';

// Use the Red Line's city centre for everyone, including remote demo viewers.
const forecastUrl='https://api.open-meteo.com/v1/forecast?latitude=32.08&longitude=34.78'
  +'&current=weather_code,cloud_cover,precipitation&daily=sunrise,sunset'
  +'&timezone=Asia%2FJerusalem&timeformat=unixtime&forecast_days=2';
const localHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',hourCycle:'h23'});
const refreshMs=15*60_000;
type Forecast={
  current:{weather_code:number;cloud_cover:number;precipitation:number};
  daily:{sunrise:number[];sunset:number[]};
};

export function weatherType(current:Forecast['current']):Weather{
  const {weather_code:code,cloud_cover,precipitation}=current;
  if(precipitation>0 || code>=51)return 'rain';
  if(code===45 || code===48)return 'fog';
  return code===2 || code===3 || cloud_cover>=50?'cloudy':'clear';
}

export function daylightAt(now:number,daily?:Forecast['daily']):Time{
  // The API returns absolute Unix seconds. Check tomorrow too after midnight.
  const seconds=now/1000;
  const twilight=30*60;
  if(daily && seconds<=daily.sunset.at(-1)!+8*3600){
    for(const [index,rise] of daily.sunrise.entries()){
      const set=daily.sunset[index];
      if(Math.abs(seconds-rise)<=twilight)return 'sunrise';
      if(Math.abs(seconds-set)<=twilight)return 'sunset';
      if(seconds>rise && seconds<set)return 'day';
    }
    return 'night';
  }
  const hour=Number(localHour.format(now));
  return hour>=6 && hour<18?'day':'night';
}

export function useLocalWeather(enabled:boolean){
  const [now,setNow]=useState(Date.now);
  const [forecast,setForecast]=useState<Forecast>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!enabled)return;
    let nextUpdate=0;
    const controller=new AbortController();
    async function refresh(){
      if(document.hidden)return;
      const timestamp=Date.now();
      setNow(timestamp);
      if(timestamp<nextUpdate)return;
      nextUpdate=timestamp+refreshMs;
      try{
        const response=await fetch(forecastUrl,{
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])
        });
        if(!response.ok)throw new Error('Weather unavailable');
        const data:Forecast=await response.json();
        const {current,daily}=data;
        if(![current.weather_code,current.cloud_cover,current.precipitation].every(Number.isFinite)
          || !daily.sunrise.length || daily.sunrise.length!==daily.sunset.length
          || !daily.sunrise.every((rise,i)=>Number.isFinite(rise) && Number.isFinite(daily.sunset[i]) && rise<daily.sunset[i])){
          throw new Error('Incomplete weather data');
        }
        if(controller.signal.aborted)return;
        setForecast(data);
        setFailed(false);
      }catch{
        if(controller.signal.aborted)return;
        setFailed(true);
        nextUpdate=Date.now()+60_000;
      }
    }
    refresh();
    const timer=window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[enabled]);
  return {
    time:daylightAt(now,forecast?.daily),
    weather:forecast?weatherType(forecast.current):undefined,
    failed
  };
}
