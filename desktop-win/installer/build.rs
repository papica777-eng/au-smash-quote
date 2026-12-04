fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("../assets/autoquote.ico");
        res.set("ProductName", "AutoQuote AU Setup");
        res.set("FileDescription", "AutoQuote AU — Windows Desktop Installer");
        res.set("CompanyName", "DigitalWorld AU");
        res.set("LegalCopyright", "Copyright (c) 2026 DigitalWorld AU (Melbourne VIC)");
        res.compile().expect("embed installer icon");
    }
}
