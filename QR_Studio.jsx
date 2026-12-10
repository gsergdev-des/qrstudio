
/*
    QR STUDIO for Adobe InDesign
    Version 1.2

    Features:
    - Native InDesign QR generation
    - SVG logo placement
    - Optional white background
    - Square / Circle / Rounded square
    - Adjustable background size
    - Adjustable corner radius
    - Independent vector objects
    - Automatic grouping
    - Single Undo operation
*/

(function () {

    if (app.documents.length === 0) {
        alert("Сначала открой документ InDesign.");
        return;
    }

    var doc = app.activeDocument;

    // =========================================
    // DIALOG
    // =========================================

    var dlg = new Window("dialog", "QR Studio 1.2");

    dlg.orientation = "column";
    dlg.alignChildren = "fill";
    dlg.spacing = 12;
    dlg.margins = 18;

    var header = dlg.add("statictext", undefined,
        "QR STUDIO  |  Vector QR Generator");

    header.graphics.font =
        ScriptUI.newFont("Arial", "BOLD", 16);

    // -----------------------------------------
    // QR CONTENT
    // -----------------------------------------

    var dataPanel = dlg.add("panel",
        undefined, "QR Content");

    dataPanel.orientation = "column";
    dataPanel.alignChildren = "fill";
    dataPanel.margins = 12;

    dataPanel.add("statictext", undefined,
        "URL или текст:");

    var dataInput = dataPanel.add("edittext",
        undefined, "https://example.com",
        {
            multiline: true,
            scrolling: true
        });

    dataInput.preferredSize = [360, 65];

    // -----------------------------------------
    // SVG LOGO
    // -----------------------------------------

    var logoPanel = dlg.add("panel",
        undefined, "SVG Logo");

    logoPanel.orientation = "column";
    logoPanel.alignChildren = "fill";
    logoPanel.margins = 12;

    var logoRow = logoPanel.add("group");

    var logoPath = logoRow.add("edittext",
        undefined, "");

    logoPath.preferredSize = [270, 25];

    var browseButton = logoRow.add("button",
        undefined, "Browse...");

    browseButton.onClick = function () {

        var f = File.openDialog(
            "Выбери SVG-логотип",
            "*.svg"
        );

        if (f) {
            logoPath.text = f.fsName;
        }
    };

    // -----------------------------------------
    // SETTINGS
    // -----------------------------------------

    var settings = dlg.add("panel",
        undefined, "Settings");

    settings.orientation = "column";
    settings.alignChildren = "fill";
    settings.spacing = 8;
    settings.margins = 12;

    // QR SIZE

    var sizeRow = settings.add("group");

    sizeRow.add("statictext", undefined,
        "Размер QR (мм):");

    var qrSize = sizeRow.add("edittext",
        undefined, "40");

    qrSize.characters = 8;

    // LOGO SIZE

    var logoRow2 = settings.add("group");

    logoRow2.add("statictext", undefined,
        "Размер логотипа (%):");

    var logoSize = logoRow2.add("edittext",
        undefined, "20");

    logoSize.characters = 8;

    // -----------------------------------------
    // BACKGROUND OPTIONS
    // -----------------------------------------

    var bgCheck = settings.add("checkbox",
        undefined, "Белая подложка под логотипом");

    bgCheck.value = true;

    // BACKGROUND SIZE

    var bgRow = settings.add("group");

    bgRow.add("statictext", undefined,
        "Размер подложки (%):");

    var bgSize = bgRow.add("edittext",
        undefined, "24");

    bgSize.characters = 8;

    // BACKGROUND SHAPE

    var shapeRow = settings.add("group");

    shapeRow.add("statictext", undefined,
        "Форма подложки:");

    var shapeList = shapeRow.add("dropdownlist",
        undefined, [
            "Квадрат",
            "Круг",
            "Скруглённый квадрат"
        ]);

    shapeList.selection = 2;

    // CORNER RADIUS

    var radiusRow = settings.add("group");

    radiusRow.add("statictext", undefined,
        "Скругление углов (%):");

    var radiusSize = radiusRow.add("edittext",
        undefined, "20");

    radiusSize.characters = 8;

    // -----------------------------------------
    // ENABLE / DISABLE SETTINGS
    // -----------------------------------------

    function updateControls() {

        var enabled = bgCheck.value;

        bgSize.enabled = enabled;
        shapeList.enabled = enabled;

        radiusRow.enabled =
            enabled && shapeList.selection &&
            shapeList.selection.index === 2;
    }

    bgCheck.onClick = updateControls;

    shapeList.onChange = updateControls;

    updateControls();

    // -----------------------------------------
    // BUTTONS
    // -----------------------------------------

    var buttons = dlg.add("group");

    buttons.alignment = "right";

    buttons.add("button", undefined,
        "Cancel", { name: "cancel" });

    buttons.add("button", undefined,
        "Create QR", { name: "ok" });

    if (dlg.show() !== 1) return;

    // =========================================
    // VALIDATION
    // =========================================

    var content = dataInput.text;
    var logoFile = File(logoPath.text);

    var qrMM = Number(
        qrSize.text.replace(",", ".")
    );

    var logoPercent = Number(
        logoSize.text.replace(",", ".")
    );

    var bgPercent = Number(
        bgSize.text.replace(",", ".")
    );

    var radiusPercent = Number(
        radiusSize.text.replace(",", ".")
    );

    if (!content || !content.length) {
        alert("Введите содержимое QR-кода.");
        return;
    }

    if (!logoFile.exists ||
        logoFile.name.toLowerCase().slice(-4) !== ".svg") {

        alert("Выбери существующий SVG-файл.");
        return;
    }

    if (isNaN(qrMM) || qrMM < 15 || qrMM > 500) {
        alert("Размер QR должен быть от 15 до 500 мм.");
        return;
    }

    if (isNaN(logoPercent) ||
        logoPercent < 5 || logoPercent > 30) {

        alert("Размер логотипа должен быть от 5 до 30%.");
        return;
    }

    if (bgCheck.value) {

        if (isNaN(bgPercent) ||
            bgPercent < logoPercent ||
            bgPercent > 40) {

            alert(
                "Размер подложки должен быть не меньше логотипа и не больше 40%."
            );

            return;
        }

        if (shapeList.selection.index === 2 &&
            (isNaN(radiusPercent) ||
            radiusPercent < 0 ||
            radiusPercent > 50)) {

            alert(
                "Радиус скругления должен быть от 0 до 50%."
            );

            return;
        }
    }

    // =========================================
    // GENERATION
    // =========================================

    function createQR() {

        var page = app.activeWindow.activePage;

        // mm -> points

        var mmToPt = 72 / 25.4;

        var qrPt = qrMM * mmToPt;

        var logoPt =
            qrPt * logoPercent / 100;

        var bgPt =
            qrPt * bgPercent / 100;

        var radiusPt =
            bgPt * radiusPercent / 100;

        // CENTER OF ACTIVE PAGE

        var pb = page.bounds;

        var centerY =
            (pb[0] + pb[2]) / 2;

        var centerX =
            (pb[1] + pb[3]) / 2;

        var top = centerY - qrPt / 2;
        var left = centerX - qrPt / 2;

        // SWATCHES

        var black = doc.swatches.itemByName("Black");
        var none = doc.swatches.itemByName("None");
        var paper = doc.swatches.itemByName("Paper");

        if (!black.isValid ||
            !none.isValid ||
            !paper.isValid) {

            throw new Error(
                "Не найдены цвета Black / None / Paper."
            );
        }

        // -------------------------------------
        // QR CODE
        // -------------------------------------

        var qrFrame = page.rectangles.add();

        qrFrame.geometricBounds = [
            top,
            left,
            top + qrPt,
            left + qrPt
        ];

        qrFrame.fillColor = none;
        qrFrame.strokeColor = none;

        if (typeof qrFrame.createPlainTextQRCode !== "function") {

            throw new Error(
                "Метод createPlainTextQRCode недоступен."
            );
        }

        qrFrame.createPlainTextQRCode(
            content,
            black
        );

        qrFrame.geometricBounds = [
            top,
            left,
            top + qrPt,
            left + qrPt
        ];

        // -------------------------------------
        // BACKGROUND
        // -------------------------------------

        var bgFrame = null;

        if (bgCheck.value) {

            var bgTop =
                centerY - bgPt / 2;

            var bgLeft =
                centerX - bgPt / 2;

            var bgBottom =
                bgTop + bgPt;

            var bgRight =
                bgLeft + bgPt;

            var shapeIndex =
                shapeList.selection.index;

            // SQUARE

            if (shapeIndex === 0) {

                bgFrame = page.rectangles.add();

                bgFrame.geometricBounds = [
                    bgTop,
                    bgLeft,
                    bgBottom,
                    bgRight
                ];
            }

            // CIRCLE

            else if (shapeIndex === 1) {

                bgFrame = page.ovals.add();

                bgFrame.geometricBounds = [
                    bgTop,
                    bgLeft,
                    bgBottom,
                    bgRight
                ];
            }

            // ROUNDED SQUARE

            else if (shapeIndex === 2) {

                bgFrame = page.rectangles.add();

                bgFrame.geometricBounds = [
                    bgTop,
                    bgLeft,
                    bgBottom,
                    bgRight
                ];

                bgFrame.topLeftCornerOption =
                    CornerOptions.ROUNDED_CORNER;

                bgFrame.topRightCornerOption =
                    CornerOptions.ROUNDED_CORNER;

                bgFrame.bottomLeftCornerOption =
                    CornerOptions.ROUNDED_CORNER;

                bgFrame.bottomRightCornerOption =
                    CornerOptions.ROUNDED_CORNER;

                bgFrame.topLeftCornerRadius =
                    radiusPt;

                bgFrame.topRightCornerRadius =
                    radiusPt;

                bgFrame.bottomLeftCornerRadius =
                    radiusPt;

                bgFrame.bottomRightCornerRadius =
                    radiusPt;
            }

            bgFrame.fillColor = paper;
            bgFrame.strokeColor = none;
        }

        // -------------------------------------
        // SVG LOGO
        // -------------------------------------

        var logoTop =
            centerY - logoPt / 2;

        var logoLeft =
            centerX - logoPt / 2;

        var logoFrame = page.rectangles.add();

        logoFrame.geometricBounds = [
            logoTop,
            logoLeft,
            logoTop + logoPt,
            logoLeft + logoPt
        ];

        logoFrame.fillColor = none;
        logoFrame.strokeColor = none;

        logoFrame.place(logoFile);

        logoFrame.fit(
            FitOptions.PROPORTIONALLY
        );

        logoFrame.fit(
            FitOptions.CENTER_CONTENT
        );

        // -------------------------------------
        // GROUP OBJECTS
        // -------------------------------------

        var objects = [qrFrame];

        if (bgFrame !== null) {
            objects.push(bgFrame);
        }

        objects.push(logoFrame);

        var result = page.groups.add(objects);

        try {

            result.name =
                "QR Studio - " +
                content.substring(0, 30);

            result.label =
                "QR_STUDIO_VECTOR";

        } catch (e) {}

        app.select(result);
    }

    // =========================================
    // ONE UNDO STEP
    // =========================================

    try {

        app.doScript(
            createQR,
            ScriptLanguage.JAVASCRIPT,
            undefined,
            UndoModes.ENTIRE_SCRIPT,
            "QR Studio - Create QR"
        );

        alert(
            "QR-код успешно создан!\n\n" +
            "QR, подложка и SVG-логотип сгруппированы.\n" +
            "Все объекты остаются независимыми."
        );

    } catch (err) {

        alert(
            "Ошибка создания QR-кода:\n\n" +
            err.message +
            "\n\nСтрока: " + err.line
        );

    }

})();
