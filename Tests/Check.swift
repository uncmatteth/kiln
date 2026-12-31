@main struct Check {
    static func main() {
        for op in 0...255 {
            precondition(Commands.allowed([op,6,1,0,30,op]) == (op == 183))
        }
        for f in 0...800 {
            let c = ((f-32)*5+4)/9
            var b = [179,8,5,f>>8,f&255,c>>8,c&255,179]
            precondition(Commands.allowed(b) == (250...650).contains(f))
            b[6] += 1
            precondition(!Commands.allowed(b))
        }
        print("iPhone command guards passed")
    }
}
