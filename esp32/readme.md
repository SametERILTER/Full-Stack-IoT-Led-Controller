# İşletim Sistemleri - Yeni Bir Sistem Çağrısı Ekleme HW1

Bu proje, Linux çekirdek (6.12) kaynak kodları üzerinde modifikasyon yaparak sisteme yeni bir sistem çağrısı (`system call`) ekleme sürecini kapsamaktadır. Eklenen sistem çağrısı, çağrıyı yapan sürecin (process) o anki durumunu (Running, Sleeping vb.) çekirdek seviyesinden alıp kullanıcı alanına (user space) döndürmektedir.

## Proje Ekibi

- **Efrail Toprak Şengül** 24120205020
- **Samet Erilter** 24120205002

## Yapılan İşlemler

### 1. Sistem Çağrısının Tanımlanması
- `kernel/sys.c` dosyasına `get_my_state` fonksiyonu eklendi.
- Fonksiyon, `task_state_to_char(current)` metodunu kullanarak mevcut sürecin durumunu bir karakter dizisi olarak alır ve `copy_to_user` ile kullanıcı alanına güvenli bir şekilde aktarır.

### 2. Sistem Çağrısı Tablosuna Kayıt
- `include/uapi/asm-generic/unistd.h` dosyasına yeni sistem çağrısı için **463** numarası atanmıştır.
- Çekirdek tabloları bu numaraya göre güncellenmiştir.

### 3. Derleme ve Kurulum Süreci
- Çekirdek derleme sürecinde yaşanan disk alanı ve dosya bozulma sorunları `make clean` ve manuel `.cmd` dosyası temizliği ile aşılmıştır.
- Çekirdek, `make -j$(nproc)` komutu ile optimize edilmiş şekilde derlenmiştir.
- Yeni çekirdek `sudo make install` ve `sudo update-grub` komutları ile sisteme entegre edilmiştir.


## Program çıktısı
 `Mevcut sürecin durumu: R`
