package local.ember.remote;
final class Commands {
    static boolean allowed(byte[] b){
        if(b.length<4||b.length!=b[1]||b[0]!=b[b.length-1])return false;
        int op=b[0]&255;
        if(op==177)return b.length==9;
        if(op==178)return b.length==4&&b[2]==-1;
        if(b[2]<1||b[2]>5)return false;
        if(op==183)return b.length==6&&b[3]==0&&b[4]>=10&&b[4]<=90;
        if(op!=179||b.length!=8)return false;
        int f=(b[3]&255)*256+(b[4]&255);
        int c=(b[5]&255)*256+(b[6]&255);
        return f>=250&&f<=650&&c==Math.round((f-32)*5/9f);
    }
}
