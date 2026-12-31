package local.ember.remote;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;

@SuppressLint("MissingPermission")
public final class MainActivity extends Activity {
    static UUID uuid(String shortId) { return UUID.fromString("0000"+shortId+"-0000-1000-8000-00805f9b34fb"); }
    static final UUID SERVICE=uuid("fee7"), WRITE=uuid("fec1"), READ=uuid("fec2"), INFO=uuid("180a"), MODEL=uuid("2a24"), MAKER=uuid("2a29"), CCC=uuid("2902");
    final Handler main=new Handler(Looper.getMainLooper());
    final Map<String,BluetoothDevice> results=new HashMap<>();
    final Map<String,String> names=new HashMap<>();
    WebView web;
    SharedPreferences prefs;
    BluetoothAdapter adapter;
    ScanCallback scan;
    BluetoothGatt link;
    BluetoothGattCharacteristic output;
    boolean auto,wide,ready,control,go;
    String model;
    final Runnable timeout=()->fail("Connection timed out. Disconnect other apps and try again.");
    final Runnable finishScan=()->{stopScan();emit("end");};

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        prefs=getSharedPreferences("ember",MODE_PRIVATE);
        adapter=getSystemService(BluetoothManager.class).getAdapter();
        web=new WebView(this);
        web.setBackgroundColor(0xff161714);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff161714);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
        });
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void post(String json){main.post(()->command(json));}
        },"Ember");
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
    }
    void emit(String type,Object... fields){
        if(isDestroyed())return;
        try{
            JSONObject o=new JSONObject().put("type",type);
            for(int i=0;i<fields.length;i+=2)o.put((String)fields[i],fields[i+1]);
            web.evaluateJavascript("window.receive && receive("+o+")",null);
        }catch(JSONException ex){throw new IllegalArgumentException(ex);}
    }
    void command(String json){
        if(isDestroyed())return;
        try{
            JSONObject m=new JSONObject(json);
            switch(m.getString("op")){
                case "boot":emit("boot","saved",prefs.getString("device",""));break;
                case "scan":wide=m.optBoolean("wide");auto=m.optBoolean("auto");startScan();break;
                case "connect":connect(m.getString("id"));break;
                case "forget":prefs.edit().remove("device").apply();close();break;
                case "stop":close();break;
                case "write":write(m.getJSONArray("bytes"));break;
            }
        }catch(JSONException|SecurityException ex){fail("Check Bluetooth permissions in Settings and try again.");}
    }
    void startScan(){
        close();results.clear();names.clear();
        String[] permissions=Build.VERSION.SDK_INT>=31?
            new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT}:
            new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        for(String p:permissions)if(checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED){requestPermissions(permissions,1);return;}
        if(adapter==null||!adapter.isEnabled()||adapter.getBluetoothLeScanner()==null){fail("Turn on Bluetooth, then try again.");return;}
        scan=new ScanCallback(){
            @Override public void onScanFailed(int code){if(scan==this)fail("Bluetooth scan failed. Wait a few seconds and retry.");}
            @Override public void onScanResult(int kind,ScanResult r){
                if(scan!=this||r.getScanRecord()==null)return;
                ScanRecord rec=r.getScanRecord();
                String name=rec.getDeviceName(),id=r.getDevice().getAddress();
                if(!r.isConnectable())return;
                if(name==null)name=r.getDevice().getName();
                if(auto&&!id.equals(prefs.getString("device","")))return;
                boolean service=rec.getServiceUuids()!=null&&rec.getServiceUuids().contains(new ParcelUuid(SERVICE));
                if(!auto&&!wide&&!service&&(name==null||!name.matches("(?i).*(switch[ _-]*(2|²|go)|dr[. ]*dabber|^swg|^drd[ _-]).*")))return;
                if(results.containsKey(id))return;
                results.put(id,r.getDevice());
                names.put(id,name==null?"Nearby accessory":name);
                emit("found","id",id,"name",names.get(id),"auto",auto,"rssi",r.getRssi());
            }
        };
        adapter.getBluetoothLeScanner().startScan(null,new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scan);
        main.postDelayed(finishScan,12000);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        if(grants.length==0||Arrays.stream(grants).anyMatch(x->x!=PackageManager.PERMISSION_GRANTED)){
            fail("Allow nearby device access in Settings, then try again.");return;
        }
        startScan();
    }
    void stopScan(){
        main.removeCallbacks(finishScan);
        ScanCallback old=scan;scan=null;
        if(old!=null&&adapter!=null)try{
            BluetoothLeScanner scanner=adapter.getBluetoothLeScanner();
            if(scanner!=null)scanner.stopScan(old);
        }catch(SecurityException ignored){}
    }
    void close(){
        stopScan();main.removeCallbacks(timeout);
        ready=false;control=false;output=null;
        BluetoothGatt old=link;link=null;
        if(old!=null)try{old.disconnect();old.close();}catch(SecurityException ignored){}
    }
    void fail(String message){close();emit("error","message",message);}
    void mismatch(){fail("This device didn’t report a supported Dr. Dabber model. Select another Switch.");}
    void connect(String id){
        close();
        BluetoothDevice device=results.get(id);
        if(device==null){fail("Scan again to find that device.");return;}
        link=device.connectGatt(this,false,callbacks,BluetoothDevice.TRANSPORT_LE);
        main.postDelayed(timeout,15000);
    }
    void onLink(BluetoothGatt g,Runnable job){
        main.post(()->{if(link==g)try{job.run();}catch(SecurityException ex){fail("Allow Bluetooth access and try again.");}});
    }
    final BluetoothGattCallback callbacks=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){onLink(g,()->{
            if(status!=0||state==BluetoothProfile.STATE_DISCONNECTED){close();emit("lost");}
            else if(state==BluetoothProfile.STATE_CONNECTED&&!g.discoverServices())mismatch();
        });}
        @Override public void onServicesDiscovered(BluetoothGatt g,int status){onLink(g,()->{
            BluetoothGattService info=g.getService(INFO);
            if(status!=0||info==null||info.getCharacteristic(MODEL)==null||info.getCharacteristic(MAKER)==null||
                !g.readCharacteristic(info.getCharacteristic(MODEL)))mismatch();
        });}
        @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic c,int status){
            byte[] value=c.getValue();
            onLink(g,()->{
                if(c.getUuid().equals(uuid("2a19"))){
                    if(ready&&status==0&&value!=null&&value.length>0&&(value[0]&255)<=100)emit("battery","value",value[0]&255);
                    return;
                }
                if(status!=0||value==null){mismatch();return;}
                String v=new String(value,StandardCharsets.UTF_8).trim();
                if(c.getUuid().equals(MODEL)){
                    model=v;
                    if(!g.readCharacteristic(g.getService(INFO).getCharacteristic(MAKER)))mismatch();
                }else if(c.getUuid().equals(MAKER)){
                    String maker=v.toLowerCase(Locale.ROOT).replaceAll("[^a-z]","");
                    String kind=model.toLowerCase(Locale.ROOT).replace("²","2").replaceAll("[^a-z0-9]","").replace("drdabber","");
                    go=kind.equals("switchgo")||kind.equals("go")||kind.equals("swg");
                    if(!maker.startsWith("drdabber")||(!go&&!kind.equals("switch2"))){mismatch();return;}
                    BluetoothGattService svc=g.getService(SERVICE);
                    BluetoothGattCharacteristic input=svc==null?null:svc.getCharacteristic(READ);
                    if(input==null||input.getDescriptor(CCC)==null||(input.getProperties()&0x30)==0){
                        if(go)finishLink(g,true);else mismatch();
                        return;
                    }
                    output=svc.getCharacteristic(WRITE);
                    if(!g.setCharacteristicNotification(input,true)){mismatch();return;}
                    BluetoothGattDescriptor d=input.getDescriptor(CCC);
                    d.setValue((input.getProperties()&BluetoothGattCharacteristic.PROPERTY_NOTIFY)!=0?
                        BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE:BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
                    if(!g.writeDescriptor(d))mismatch();
                }
            });
        }
        @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status){onLink(g,()->{
            if(status!=0){mismatch();return;}
            finishLink(g,false);
        });}
        @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c){
            if(!READ.equals(c.getUuid()))return;
            byte[] data=c.getValue().clone();
            onLink(g,()->{if(ready){JSONArray a=new JSONArray();for(byte v:data)a.put(v&255);emit("packet","bytes",a);}});
        }
        @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){
            if(status!=0)onLink(g,()->fail("The Switch didn’t accept the command. Reconnect and check its settings."));
        }
    };
    void finishLink(BluetoothGatt g,boolean basic){
        main.removeCallbacks(timeout);
        String id=g.getDevice().getAddress();
        prefs.edit().putString("device",id).apply();
        ready=true;
        control=output!=null&&!go&&!basic;
        emit("ready","id",id,"model",model,"name",names.get(id),"control",control,"basic",basic);
        if(go){
            BluetoothGattService battery=g.getService(uuid("180f"));
            BluetoothGattCharacteristic level=battery==null?null:battery.getCharacteristic(uuid("2a19"));
            if(level!=null&&(level.getProperties()&BluetoothGattCharacteristic.PROPERTY_READ)!=0)g.readCharacteristic(level);
        }
    }
    void write(JSONArray array)throws JSONException{
        if(!ready||!control||array.length()>9)return;
        byte[] b=new byte[array.length()];for(int i=0;i<b.length;i++)b[i]=(byte)array.getInt(i);
        if(!Commands.allowed(b))return;
        output.setWriteType((output.getProperties()&4)!=0?BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE:BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        output.setValue(b);
        if(!link.writeCharacteristic(output))fail("Bluetooth is busy. Reconnect and check the device.");
    }
    @Override protected void onResume(){super.onResume();emit("resume");}
    @Override protected void onDestroy(){close();main.removeCallbacksAndMessages(null);web.destroy();super.onDestroy();}
}
