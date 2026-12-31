enum Commands {
    static func allowed(_ b: [Int]) -> Bool {
        guard b.count >= 4, b[1] == b.count, b.first == b.last else { return false }
        if b[0] == 177 { return b.count == 9 }
        if b[0] == 178 { return b.count == 4 && b[2] == 255 }
        guard (1...5).contains(b[2]) else { return false }
        if b[0] == 183 { return b.count == 6 && b[3] == 0 && (10...90).contains(b[4]) }
        guard b[0] == 179, b.count == 8 else { return false }
        let f = b[3]*256+b[4], c = b[5]*256+b[6]
        return (250...650).contains(f) && c == ((f-32)*5+4)/9
    }
}
