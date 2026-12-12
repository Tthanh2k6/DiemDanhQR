/**
 * ĐIỂM DANH QR: phần chạy trong Google Sheets (bản 2)
 *
 * CÀI LẦN ĐẦU (khoảng 5 phút):
 * 1. Mở Google Sheet mới, chọn Tiện ích mở rộng > Apps Script, xoá code cũ, dán toàn bộ file này, bấm Lưu.
 * 2. Bấm Triển khai > Tuỳ chọn triển khai mới > bấm bánh răng cạnh "Chọn loại" > "Ứng dụng web".
 *    Thực thi bằng tên: Tôi. Người có quyền truy cập: "Bất kỳ ai" (không chọn "Bất cứ ai có Tài khoản Google").
 *    Bấm Triển khai > Uỷ quyền truy cập. Google báo app chưa xác minh vì đây là script riêng của anh/chị:
 *    bấm dòng "Đi tới ... (không an toàn)", tích "Chọn tất cả" rồi bấm Tiếp tục.
 *    Triển khai xong hiện ra "Ứng dụng web, URL": bấm Sao chép để lát dán vào bước 3.
 * 3. Quay lại Google Sheet, tải lại trang. Menu "Điểm danh" hiện ra, bấm lần lượt:
 *    Tạo bảng mẫu > (nhập tên vào cột C) > Cấp mã cho người chưa có mã > Kết nối điện thoại (dán link vừa chép) > In thẻ QR.
 *
 * Link ghi dữ liệu có kèm khoá riêng. Ai không có khoá thì không ghi và không xem được danh sách.
 * Bảng cũ chưa có khoá vẫn chạy như trước cho tới khi bấm "Kết nối điện thoại" lần đầu.
 *
 * Dòng dưới để Google chỉ xin quyền trên đúng bảng này, không phải mọi bảng trong tài khoản.
 * @OnlyCurrentDoc
 */

var SHEET_NAME = "Data";
var FIRST_DATE_COL = 5; // cột E trở đi là các ngày điểm danh
var APP_URL = "https://tthanh2k6.github.io/DiemDanhQR/";

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Điểm danh")
    .addItem("Tạo bảng mẫu", "taoBangMau")
    .addItem("Cấp mã cho người chưa có mã", "capMa")
    .addSeparator()
    .addItem("Kết nối điện thoại", "ketNoiDienThoai")
    .addItem("In thẻ QR", "inThe")
    .addSeparator()
    .addItem("Nhập lại link triển khai", "nhapLaiLink")
    .addItem("Đổi khoá (ngắt mọi điện thoại cũ)", "doiKhoa")
    .addToUi();
}

// ---------- Cổng cho app trên điện thoại ----------

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.scannedId || p.list) {
    var key = layKhoa_();
    if (key && p.key !== key) return json_({ result: "ERROR: Sai khoá kết nối" });
    if (p.list) {
      // Danh sách tên chỉ trả khi bảng đã có khoá
      if (!key) return json_({ result: "ERROR: Sai khoá kết nối" });
      return json_({ result: "SUCCESS: LIST", people: danhSach_() });
    }
    var id = String(p.scannedId).trim();
    if (id === "TEST_CONN") return json_({ result: "SUCCESS: CONNECTION_OK" });
    return json_({ result: processScan(id, p.selectedDate) });
  }
  try {
    return HtmlService.createTemplateFromFile("Index").evaluate()
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  } catch (err) {
    return HtmlService.createHtmlOutput("<p>Điểm danh QR đang chạy. Mở app trên điện thoại để quét.</p>");
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Đánh dấu "x" cho một mã vào cột của ngày đã chọn.
 * @param {string} scannedId Mã đọc từ thẻ, ví dụ HS001
 * @param {string} selectedDate Ngày dạng YYYY-MM-DD
 */
function processScan(scannedId, selectedDate) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(selectedDate || ""));
  if (!m) return "ERROR: Ngày điểm danh không hợp lệ";
  var day = m[3] + "-" + m[2] + "-" + m[1];

  // Quét liên tục gửi nhiều lượt cùng lúc: khoá lại để không tạo hai cột cho cùng một ngày
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return "ERROR: Bảng đang bận, quét lại giúp";
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) return "ERROR: Không tìm thấy sheet '" + SHEET_NAME + "'!";
    var data = sheet.getDataRange().getValues();

    // Tìm người trước, để mã lạ không tạo ra cột ngày trống
    var row = -1;
    for (var j = 1; j < data.length; j++) {
      if (String(data[j][0]).trim() === String(scannedId).trim()) { row = j; break; }
    }
    if (row < 0) return "ERROR: Không tìm thấy ID " + scannedId;

    var col = -1, head = data[0];
    for (var i = FIRST_DATE_COL - 1; i < head.length; i++) {
      var h = Object.prototype.toString.call(head[i]) === "[object Date]"
        ? Utilities.formatDate(head[i], ss.getSpreadsheetTimeZone(), "dd-MM-yyyy")
        : String(head[i]).trim();
      if (h === day) { col = i; break; }
    }
    if (col < 0) {
      col = Math.max(head.length, FIRST_DATE_COL - 1);
      sheet.getRange(1, col + 1).setNumberFormat("@").setValue(day)
        .setBackground("#e2e2e2").setFontWeight("bold").setHorizontalAlignment("center");
      sheet.autoResizeColumn(col + 1);
    }
    sheet.getRange(row + 1, col + 1).setValue("x").setHorizontalAlignment("center");
    SpreadsheetApp.flush();
    return "SUCCESS: " + ten_(data[row]);
  } catch (err) {
    return "ERROR: " + err;
  } finally {
    lock.releaseLock();
  }
}

function ten_(r) {
  return [r[1], r[2]].map(function (v) { return v ? String(v).trim() : ""; }).filter(String).join(" ");
}

function danhSach_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) return [];
  return sheet.getDataRange().getValues().slice(1)
    .filter(function (r) { return String(r[0]).trim(); })
    .map(function (r) { return [String(r[0]).trim(), ten_(r), r[3] ? String(r[3]).trim() : ""]; });
}

// ---------- Khoá ----------

function layKhoa_() {
  return PropertiesService.getScriptProperties().getProperty("KEY") || "";
}

function taoKhoa_() {
  var k = Utilities.getUuid().replace(/-/g, "").slice(0, 20);
  PropertiesService.getScriptProperties().setProperty("KEY", k);
  return k;
}

function doiKhoa() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert("Đổi khoá?", "Mọi điện thoại đang dùng sẽ ngừng ghi được cho tới khi quét lại mã kết nối.", ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  taoKhoa_();
  ketNoiDienThoai();
}

/**
 * Link ghi dữ liệu kèm khoá. Người dùng dán link một lần rồi bảng nhớ luôn.
 * Không lấy từ ScriptApp.getService().getUrl(): gọi từ menu nó trả về link của bản khác, mở ra báo 404.
 */
function linkGhi_() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty("LINK") || "";
  if (!url) {
    var ui = SpreadsheetApp.getUi();
    var r = ui.prompt("Dán link ứng dụng web", "Link hiện ra lúc triển khai xong, kết thúc bằng /exec. Xem lại ở Apps Script > Triển khai > Quản lý tùy chọn triển khai.", ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return "";
    url = r.getResponseText().trim();
    if (!/^https:\/\/script\.google\.com\/\S+\/exec$/.test(url)) { ui.alert("Link chưa đúng, link phải bắt đầu bằng https://script.google.com và kết thúc bằng /exec."); return ""; }
    props.setProperty("LINK", url);
  }
  return url + "?key=" + (layKhoa_() || taoKhoa_());
}

function nhapLaiLink() {
  PropertiesService.getScriptProperties().setProperty("LINK", "");
  ketNoiDienThoai();
}

// ---------- Các mục trong menu ----------

function taoBangMau() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(SHEET_NAME)) { SpreadsheetApp.getUi().alert("Đã có sheet \"" + SHEET_NAME + "\", em giữ nguyên."); return; }
  var sheet = ss.insertSheet(SHEET_NAME, 0);
  sheet.getRange("A:A").setNumberFormat("@");
  sheet.getRange(1, 1, 1, 4).setValues([["Mã", "Danh xưng (không bắt buộc)", "Họ tên", "Lớp hoặc nhóm"]])
    .setFontWeight("bold").setBackground("#e2e2e2");
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(3);
  sheet.setColumnWidth(2, 190);
  sheet.setColumnWidth(3, 200);
  sheet.setColumnWidth(4, 130);
  sheet.getRange("C2").activate(); // để dán danh sách tên là vào đúng chỗ
}

function capMa() {
  var ui = SpreadsheetApp.getUi();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) { ui.alert("Chưa có sheet \"" + SHEET_NAME + "\". Bấm Tạo bảng mẫu trước."); return; }
  var data = sheet.getDataRange().getValues(), used = {}, seen = {}, dup = [], max = 0, n = 0;
  // Dán nhầm vào dòng 1 thì tên đầu tiên đè lên tiêu đề và bị bỏ sót
  if (!/tên|name/i.test(String(data[0][2]))) {
    ui.alert("Ô C1 phải là tiêu đề \"Họ tên\", hiện đang là \"" + data[0][2] + "\". Sửa lại dòng 1, để tên bắt đầu từ dòng 2, rồi bấm lại giúp em.");
    return;
  }
  data.slice(1).forEach(function (r) {
    var id = String(r[0]).trim(), m = /^HS(\d+)$/.exec(id);
    if (!id) return;
    if (seen[id]) dup.push(id);
    seen[id] = used[id] = true;
    if (m) max = Math.max(max, Number(m[1]));
  });
  for (var j = 1; j < data.length; j++) {
    if (String(data[j][0]).trim() || !String(data[j][2]).trim()) continue;
    max++;
    sheet.getRange(j + 1, 1).setNumberFormat("@").setValue("HS" + ("00" + max).slice(-Math.max(3, String(max).length)));
    n++;
  }
  SpreadsheetApp.flush(); // ghi xong mới báo, không thì cột Mã còn trống suốt lúc hộp báo đang mở
  ui.alert("Đã cấp mã cho " + n + " người." + (dup.length ? "\n\nCó mã bị trùng, cần sửa tay: " + dup.join(", ") : ""));
}

function ketNoiDienThoai() {
  var link = linkGhi_();
  if (!link) return;
  moHop_("Kết nối điện thoại", link, APP_URL + "#ket-noi=" + encodeURIComponent(link),
    "Dùng camera điện thoại quét mã này. App mở ra và tự kết nối với bảng. Chỉ đưa mã cho người phụ trách điểm danh, vì ai có mã là ghi được vào bảng.", "Mở app trên máy này");
}

function inThe() {
  var link = linkGhi_();
  if (!link) return;
  moHop_("In thẻ QR", link, APP_URL + "the.html#ket-noi=" + encodeURIComponent(link),
    "Bấm nút để mở trang in. Danh sách tên tự nạp từ bảng này.", "Mở trang in thẻ", true);
}

/** Hộp thoại tự gọi thử link trước, link chạy mới đưa mã và nút bấm ra. */
function moHop_(title, link, url, note, button, noQr) {
  var html = '<style>body{font:15px/1.5 Arial,sans-serif;margin:0;text-align:center;color:#141b18}svg{width:260px;height:260px}a{display:inline-block;margin-top:8px;padding:10px 18px;border-radius:6px;background:#141b18;color:#fff;text-decoration:none}</style>'
    + '<p id="cho">Đang thử kết nối...</p><div id="ok" hidden>'
    + (noQr ? "" : '<div id="q"></div><script src="' + APP_URL + 'qr.js"></script>')
    + "<p>" + note + '</p><a target="_blank" rel="noopener" href="' + url + '">' + button + "</a></div>"
    + "<script>"
    + (noQr ? "" : "var q=qrcode(0,'L');q.addData(" + JSON.stringify(url) + ");q.make();document.getElementById('q').innerHTML=q.createSvgTag({scalable:true,margin:2});")
    + "var c=document.getElementById('cho');fetch(" + JSON.stringify(link + "&scannedId=TEST_CONN") + ").then(function(r){return r.json()}).then(function(o){if(!/^SUCCESS/.test(o.result))throw 0;c.hidden=true;document.getElementById('ok').hidden=false})"
    + ".catch(function(){c.textContent='Link triển khai chưa chạy được. Kiểm lại: người có quyền truy cập phải là \"Bất kỳ ai\". Sau đó vào menu Điểm danh, bấm \"Nhập lại link triển khai\" và dán link kết thúc bằng /exec.'})</script>";
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(420).setHeight(noQr ? 170 : 460), title);
}
