package local.ember.remote;
public class Check {
    public static void main(String[] args){
        for(int op=0; op<256; op++){
            byte[] b={(byte)op,6,1,0,30,(byte)op};
            if(Commands.allowed(b)!=(op==183))throw new AssertionError(op);
        }
        for(int f=0; f<=800; f++){
            int c=Math.round((f-32)*5/9f);
            byte[] b={(byte)179,8,5,(byte)(f>>8),(byte)f,(byte)(c>>8),(byte)c,(byte)179};
            if(Commands.allowed(b)!=(f>=250&&f<=650))throw new AssertionError(f);
            b[6]++;
            if(Commands.allowed(b))throw new AssertionError("inconsistent temperature");
        }
        System.out.println("Android command guards passed");
    }
}
