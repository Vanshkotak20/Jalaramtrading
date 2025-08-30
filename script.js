function startPayment(productName, amount) {
    var options = {
        key: "YOUR_RAZORPAY_KEY_ID", // Replace with your Razorpay Key ID
        amount: amount * 100, // Amount is in paise
        currency: "INR",
        name: "Jalaram Trading",
        description: productName,
        image: "https://via.placeholder.com/150", // Optional logo
        handler: function (response) {
            alert("Payment successful! Payment ID: " + response.razorpay_payment_id);
        },
        prefill: {
            name: "",
            email: "",
            contact: ""
        },
        notes: {
            address: "Jalaram Trading Office"
        },
        theme: {
            color: "#d32f2f"
        }
    };
    var rzp = new Razorpay(options);
    rzp.open();
}
